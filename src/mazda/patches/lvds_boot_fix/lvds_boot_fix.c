/*
 * lvds_boot_fix.c -- LD_PRELOAD shim for the system_mazda_my14 service (74.00.324).
 *
 * Purpose: prevent 1-2 minute boot animation freezes (TranLogoEnd stuck on screen)
 * and background 10 Hz retry/log spam on aftermarket LVDS displays when UART
 * NormalMode handshakes fail.
 *
 * How the stock code behaves:
 *   - During startup and display wakeups, lvds_service attempts the UART
 *     NormalMode command up to 3 times. When an aftermarket display returns an
 *     invalid/corrupted response, lvds_service emits LVDS_Signal_NormalModeResp(0).
 *   - /jci/system/svcjciblmsystem.so (loaded by sm_svclauncher without
 *     RTLD_GLOBAL) registers display_normal_confirmed_cb via a PLT call to
 *     LVDS_NormalModeResp_enable() in /jci/lib/libjcilvds_client.so.
 *   - When status == 0 reaches DisplayStateManager::onDisplayEvent(), it cancels
 *     the --lvds_timeout=1000 safety timer and immediately re-queues Normal at
 *     ~10 Hz until the ~120 s state-machine failsafe trips.
 *
 * What we do:
 *   - Interpose LVDS_NormalModeResp_enable() when running inside
 *     /jci/system/svcjciblmsystem.so.
 *   - When enabling with a non-NULL callback, store the real callback and pass a
 *     wrapper callback that remaps status 0 -> 1 before forwarding to the real
 *     callback (when disabling, if cb matches the stored real callback, forward
 *     the wrapper pointer so client unregistration sees the same address).
 *   - All other processes, enable == 0 with another callback, and status != 0
 *     callbacks pass through untouched.
 *
 * Safety: system_mazda_my14 has reset_board="yes". No constructor runs at load
 * time and no threads are started. Only libc/libdl/libpthread are linked (no
 * clock_gettime / librt for the head unit's old glibc). Missing originals are
 * logged once, retried on later calls, and return -1 cleanly.
 *
 * Log: /tmp/lvds-boot-fix.log (tmpfs, capped at 32 KB).
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdarg.h>
#include <stdio.h>
#include <sys/stat.h>
#include <time.h>

#define EXPORT __attribute__((visibility("default")))
#define LOG_LIMIT 32768

typedef void (*normal_mode_resp_cb)(void *conn, short status, void *user);
typedef int (*normal_mode_resp_enable_fn)(void *conn, int enable,
                                          normal_mode_resp_cb cb, void *user);

static const char *const kSymbol = "LVDS_NormalModeResp_enable";
static const char *const kClientSo = "/jci/lib/libjcilvds_client.so";
static const char *const kSystemSo = "/jci/system/svcjciblmsystem.so";
static const char *const kLog = "/tmp/lvds-boot-fix.log";

static void *g_real;
static void *g_real_cb;
static int g_in_system;
static int g_missing_logged;

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      normal_mode_resp_cb cb, void *user);

static void log_line(const char *format, ...)
{
    struct stat st;
    FILE *f;
    va_list args;

    if (stat(kLog, &st) == 0 && st.st_size > LOG_LIMIT)
        return;
    f = fopen(kLog, "a");
    if (f == NULL)
        return;
    fprintf(f, "@%ld ", (long)time(NULL));
    va_start(args, format);
    vfprintf(f, format, args);
    va_end(args);
    fputc('\n', f);
    fclose(f);
}

static normal_mode_resp_enable_fn find_original(void)
{
    void *self = (void *)&LVDS_NormalModeResp_enable;
    void *found = __atomic_load_n(&g_real, __ATOMIC_ACQUIRE);
    void *handle;

    if (found != NULL)
        return (normal_mode_resp_enable_fn)found;
    found = dlsym(RTLD_NEXT, kSymbol);
    if (found == NULL || found == self) {
        found = NULL;
        handle = dlopen(kClientSo, RTLD_NOW | RTLD_NOLOAD);
        if (handle != NULL) {
            found = dlsym(handle, kSymbol);
            if (found == self)
                found = NULL;
            dlclose(handle);
        }
    }
    if (found != NULL)
        __atomic_store_n(&g_real, found, __ATOMIC_RELEASE);
    return (normal_mode_resp_enable_fn)found;
}

static int in_system_service(void)
{
    void *handle;

    if (__atomic_load_n(&g_in_system, __ATOMIC_ACQUIRE))
        return 1;
    handle = dlopen(kSystemSo, RTLD_NOW | RTLD_NOLOAD);
    if (handle == NULL)
        return 0;
    dlclose(handle);
    __atomic_store_n(&g_in_system, 1, __ATOMIC_RELEASE);
    return 1;
}

static void normal_mode_resp_wrapper(void *conn, short status, void *user)
{
    normal_mode_resp_cb cb = (normal_mode_resp_cb)__atomic_load_n(&g_real_cb, __ATOMIC_ACQUIRE);

    if (cb == NULL)
        return;
    if (status == 0) {
        log_line("NormalModeResp status 0 -> 1");
        status = 1;
    }
    cb(conn, status, user);
}

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      normal_mode_resp_cb cb, void *user)
{
    normal_mode_resp_enable_fn real;

    real = find_original();
    if (real == NULL) {
        if (!__atomic_exchange_n(&g_missing_logged, 1, __ATOMIC_ACQ_REL))
            log_line("original %s not found", kSymbol);
        return -1;
    }
    if (in_system_service() && cb != NULL && cb != &normal_mode_resp_wrapper) {
        if (enable != 0) {
            __atomic_store_n(&g_real_cb, (void *)cb, __ATOMIC_RELEASE);
            return real(conn, enable, normal_mode_resp_wrapper, user);
        }
        if ((void *)cb == __atomic_load_n(&g_real_cb, __ATOMIC_ACQUIRE))
            return real(conn, enable, normal_mode_resp_wrapper, user);
    }
    return real(conn, enable, cb, user);
}
