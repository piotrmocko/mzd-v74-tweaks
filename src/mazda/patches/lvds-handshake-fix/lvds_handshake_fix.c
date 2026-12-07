/*
 * lvds_handshake_fix.c -- LD_PRELOAD shim for the system_mazda_my14 service (74.00.324).
 *
 * Purpose: prevent 1-2 minute boot animation freezes (TranLogoEnd stuck on screen),
 * 15 s ACC-OFF Delay/Ending Screen timeouts, 10.5 s Delay -> Standby timeouts,
 * and background UART retry/log spam on aftermarket LVDS displays when UART mode
 * handshakes fail.
 *
 * How the stock code behaves:
 *   - During startup, wakeup, ACC-OFF Delay entry, and Standby entry,
 *     /jci/lvds/lvds_service (pid=61) sends the UART NormalMode, ExtendMode, or
 *     SleepMode command up to 3 times. When an aftermarket display returns an
 *     invalid/corrupted response, lvds_service emits the matching *ModeResp(0).
 *   - /jci/system/svcjciblmsystem.so (loaded by sm_svclauncher without
 *     RTLD_GLOBAL) registers display_*_confirmed_cb via PLT calls to
 *     LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable(), and
 *     LVDS_SleepModeResp_enable() in /jci/lib/libjcilvds_client.so.
 *   - When status == 0 reaches DisplayStateManager::onDisplayEvent(), it retries:
 *       * NormalMode (boot/wakeup): ~10 Hz until the ~120 s failsafe trips.
 *       * ExtendMode (ACC OFF): ~1 Hz for ~15 s until SYSTEM_NormalState ->
 *         SYSTEM_DelayState times out, delaying the Ending Screen & outro.
 *       * SleepMode (Standby): ~1 Hz for ~10 s until SYSTEM_DelayState ->
 *         SYSTEM_StandbyState times out and keeps retrying during standby.
 *
 * What we do:
 *   - Interpose LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable(), and
 *     LVDS_SleepModeResp_enable() when running inside
 *     /jci/system/svcjciblmsystem.so.
 *   - When enabling with a non-NULL callback, store the real callback and pass a
 *     per-mode wrapper callback (when disabling, if cb matches the stored real
 *     callback, forward the wrapper pointer so client unregistration sees the
 *     same address).
 *   - Preserve stock retries for isolated/transient failures (e.g. 1-3x NormalMode
 *     failures seen on factory displays) using a per-mode consecutive-zero
 *     threshold within a 10 s sliding window (ZERO_STREAK_WINDOW_SEC):
 *       * NormalModeResp: remap 0 -> 1 on the 4th consecutive 0 (~0.4 s at 10 Hz).
 *       * ExtendModeResp: remap 0 -> 1 on the 1st 0 (after lvds_service's 3 UART
 *         retries, so Ending Screen starts promptly before ACC-cut displays blank).
 *       * SleepModeResp:  remap 0 -> 1 on the 3rd consecutive 0 (~2.2 s at 1 Hz).
 *   - Any status != 0 delivery, or a gap > 10 s between status == 0 events, resets
 *     that hook's streak to 0. Once a streak reaches remap_after, the shim logs it,
 *     resets the streak, and forwards status == 1.
 *   - All other processes, enable == 0 with another callback, and status != 0
 *     callbacks pass through untouched.
 *
 * Safety: system_mazda_my14 has reset_board="yes". No constructor runs at load
 * time and no threads are started. Only libc/libdl/libpthread are linked (no
 * clock_gettime / librt for the head unit's old glibc). Missing originals are
 * logged once per symbol, retried on later calls, and return -1 cleanly.
 * dispatch_mode_resp runs on the single D-Bus mainloop thread in system_mazda_my14.
 *
 * Log: /tmp/lvds-handshake-fix.log (tmpfs, capped at 32 KB).
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdarg.h>
#include <stdio.h>
#include <sys/stat.h>
#include <time.h>

#define EXPORT __attribute__((visibility("default")))
#define LOG_LIMIT 32768
#define ZERO_STREAK_WINDOW_SEC 10

typedef void (*mode_resp_cb)(void *conn, short status, void *user);
typedef int (*mode_resp_enable_fn)(void *conn, int enable,
                                   mode_resp_cb cb, void *user);

struct mode_resp_hook {
    const char *symbol;
    const char *label;
    mode_resp_cb wrapper;
    unsigned int remap_after;
    void *real;
    void *real_cb;
    unsigned int zero_streak;
    long last_zero_time;
    int missing_logged;
};

static const char *const kClientSo = "/jci/lib/libjcilvds_client.so";
static const char *const kSystemSo = "/jci/system/svcjciblmsystem.so";
static const char *const kLog = "/tmp/lvds-handshake-fix.log";

static int g_in_system;

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user);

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

static mode_resp_enable_fn find_original(struct mode_resp_hook *hook, void *self)
{
    void *found = __atomic_load_n(&hook->real, __ATOMIC_ACQUIRE);
    void *handle;

    if (found != NULL)
        return (mode_resp_enable_fn)found;
    found = dlsym(RTLD_NEXT, hook->symbol);
    if (found == NULL || found == self) {
        found = NULL;
        handle = dlopen(kClientSo, RTLD_NOW | RTLD_NOLOAD);
        if (handle != NULL) {
            found = dlsym(handle, hook->symbol);
            if (found == self)
                found = NULL;
            dlclose(handle);
        }
    }
    if (found != NULL)
        __atomic_store_n(&hook->real, found, __ATOMIC_RELEASE);
    return (mode_resp_enable_fn)found;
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

static void dispatch_mode_resp(struct mode_resp_hook *hook,
                               void *conn, short status, void *user)
{
    mode_resp_cb cb = (mode_resp_cb)__atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE);

    if (cb == NULL)
        return;
    if (status != 0) {
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        cb(conn, status, user);
        return;
    }

    long now = (long)time(NULL);

    if (hook->last_zero_time != 0 &&
        (now < hook->last_zero_time ||
         (now - hook->last_zero_time) > ZERO_STREAK_WINDOW_SEC)) {
        hook->zero_streak = 0;
    }
    hook->zero_streak++;
    hook->last_zero_time = now;

    if (hook->zero_streak >= hook->remap_after) {
        log_line("%s status 0 -> 1 (streak %u)", hook->label, hook->zero_streak);
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        status = 1;
    }
    cb(conn, status, user);
}

static int enable_mode_resp(struct mode_resp_hook *hook, void *self,
                            void *conn, int enable,
                            mode_resp_cb cb, void *user)
{
    mode_resp_enable_fn real;

    real = find_original(hook, self);
    if (real == NULL) {
        if (!__atomic_exchange_n(&hook->missing_logged, 1, __ATOMIC_ACQ_REL))
            log_line("original %s not found", hook->symbol);
        return -1;
    }
    if (in_system_service() && cb != NULL && cb != hook->wrapper) {
        if (enable != 0) {
            hook->zero_streak = 0;
            hook->last_zero_time = 0;
            __atomic_store_n(&hook->real_cb, (void *)cb, __ATOMIC_RELEASE);
            return real(conn, enable, hook->wrapper, user);
        }
        if ((void *)cb == __atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE))
            return real(conn, enable, hook->wrapper, user);
    }
    return real(conn, enable, cb, user);
}

static void normal_mode_resp_wrapper(void *conn, short status, void *user);
static void extend_mode_resp_wrapper(void *conn, short status, void *user);
static void sleep_mode_resp_wrapper(void *conn, short status, void *user);

static struct mode_resp_hook g_normal_hook = {
    "LVDS_NormalModeResp_enable", "NormalModeResp",
    normal_mode_resp_wrapper, 4, NULL, NULL, 0, 0, 0
};
static struct mode_resp_hook g_extend_hook = {
    "LVDS_ExtendModeResp_enable", "ExtendModeResp",
    extend_mode_resp_wrapper, 1, NULL, NULL, 0, 0, 0
};
static struct mode_resp_hook g_sleep_hook = {
    "LVDS_SleepModeResp_enable", "SleepModeResp",
    sleep_mode_resp_wrapper, 3, NULL, NULL, 0, 0, 0
};

static void normal_mode_resp_wrapper(void *conn, short status, void *user)
{
    dispatch_mode_resp(&g_normal_hook, conn, status, user);
}

static void extend_mode_resp_wrapper(void *conn, short status, void *user)
{
    dispatch_mode_resp(&g_extend_hook, conn, status, user);
}

static void sleep_mode_resp_wrapper(void *conn, short status, void *user)
{
    dispatch_mode_resp(&g_sleep_hook, conn, status, user);
}

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_normal_hook, (void *)&LVDS_NormalModeResp_enable,
                            conn, enable, cb, user);
}

EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_extend_hook, (void *)&LVDS_ExtendModeResp_enable,
                            conn, enable, cb, user);
}

EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user)
{
    return enable_mode_resp(&g_sleep_hook, (void *)&LVDS_SleepModeResp_enable,
                            conn, enable, cb, user);
}
