/*
 * lvds_handshake_fix.c -- LD_PRELOAD shim for the system_mazda_my14 service (74.00.324 / 74.00.333).
 *
 * Purpose: prevent 2-minute boot animation freezes (TranLogoEnd stuck on screen),
 * 15 s ACC-OFF Delay/Ending Screen timeouts, ~10.5 s Delay -> Standby timeouts,
 * and background UART retry/log spam on aftermarket LVDS displays when UART mode
 * handshakes fail.
 *
 * How the stock code behaves:
 *   - During startup, wakeup, ACC-OFF Delay entry, and Standby entry,
 *     /jci/lvds/lvds_service (spawned from early-boot initramfs before / is
 *     mounted) sends the UART NormalMode, ExtendMode, or SleepMode command up to
 *     3 times. When an aftermarket display returns an invalid/corrupted response,
 *     lvds_service emits the matching *ModeResp(0).
 *   - /jci/system/svcjciblmsystem.so (loaded by sm_svclauncher without
 *     RTLD_GLOBAL) registers display_*_confirmed_cb via PLT calls to
 *     LVDS_NormalModeResp_enable(), LVDS_ExtendModeResp_enable(), and
 *     LVDS_SleepModeResp_enable() in /jci/lib/libjcilvds_client.so.
 *   - When status == 0 reaches DisplayStateManager::onDisplayEvent(), it retries:
 *       * NormalMode (boot/wakeup): ~10 Hz until the ~120 s failsafe trips.
 *       * ExtendMode (ACC OFF): ~1 Hz for ~15 s until SYSTEM_NormalState ->
 *         SYSTEM_DelayState times out, delaying the Ending Screen & outro.
 *       * SleepMode (Standby): ~1 Hz for ~10.5 s until SYSTEM_DelayState ->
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
 *     threshold with a 10 s inter-failure gap timeout (ZERO_STREAK_WINDOW_SEC,
 *     comparing each status == 0 timestamp against the previous status == 0):
 *       * NormalModeResp (boot / ACC-ON wakeup): remap 0 -> 1 on the 4th
 *         consecutive 0 (~0.4 s at ~10 Hz).
 *       * NormalModeResp (runtime recovery while already in Normal state, e.g.
 *         after an aftermarket 360 camera module releases LVDS): allow a longer
 *         settle window (15 consecutive 0s, ~1.7 s at ~9-10 Hz) so the LVDS mux
 *         and display deserializer can finish re-locking before stopping
 *         DisplayStateManager retries.
 *       * ExtendModeResp: remap 0 -> 1 on the 1st 0 (after lvds_service's 3 UART
 *         retries, so Ending Screen starts promptly before ACC-cut displays blank).
 *       * SleepModeResp:  remap 0 -> 1 on the 3rd consecutive 0 (~2.2 s at 1 Hz).
 *   - Post-360 LVDS signal recovery:
 *       * During >=5 s LVDS outages (360 camera takeover), lvds_service pulls
 *         GPIO 130 ("LVDS Line Diagnostics") high and never clears it when
 *         DI_LVDS_INT returns. clear_line_diag_pin() probes both
 *         "LVDS Line Diagnostics" and "gpio130" before falling back to
 *         export/unexport (handling concurrent EBUSY), and runs on status != 0,
 *         on the first status == 0 of a burst (start or expired streak), and
 *         once before apply_video_tuning() on remap to avoid repeated
 *         export/unexport churn during 10 Hz retry bursts.
 *       * Because lvds_service only runs InitRegisters_Id (Serializer
 *         Pre-Emphasis + Deserializer Equalizer) when LVDS_SendNormalMode()
 *         succeeds, aftermarket displays that always fail NormalMode never get
 *         OEM Maxim GMSL register tuning. Immediately after forwarding any
 *         remapped NormalModeResp (0 -> 1, both boot/ACC-ON wakeup and runtime
 *         recovery) so DisplayStateManager stops calling LVDS_SetNormalMode_svc
 *         (which flushes lvds_service's queue), invoke LVDS_SetVideoTuning()
 *         with validated NVRAM tuneLvds_* values (rejecting negative, malformed,
 *         or out-of-range values and falling back to OEM defaults 0, 0, 1, 1).
 *   - Any status != 0 delivery, a gap > 10 s between consecutive status == 0
 *     events, a backwards clock jump (now < last_zero_time), or callback
 *     re-registration (enable != 0) resets that hook's streak to 0.
 *     ExtendModeResp and SleepModeResp reset all normal-mode state
 *     (zero_streak, last_zero_time, g_normal_confirmed, g_runtime_settle_active)
 *     so the next wakeup uses NORMAL_BOOT_REMAP_AFTER (4). Once a streak
 *     reaches the active threshold, the shim logs it, resets the streak, and
 *     forwards status == 1.
 *   - All other processes, enable == 0 with another callback, and status != 0
 *     callbacks pass through untouched (except clearing a stuck high Line
 *     Diagnostics pin if present on NormalModeResp).
 *
 * Safety: system_mazda_my14 has reset_board="yes" in
 * /jci/sm/sm.conf and /jci/sm/sm_WCP.conf. No
 * constructor runs at load time and no threads are started. Only
 * libc/libdl/libpthread are linked (no clock_gettime / librt for the head
 * unit's old glibc). Missing originals are logged once per symbol, retried on
 * later calls, and return -1 cleanly. real and real_cb use atomic loads/stores;
 * streak/state fields are accessed on the D-Bus callback loop after
 * registration.
 *
 * Logging: writes via syslog() (LOG_INFO / LOG_WARNING, without calling
 * openlog()/closelog()) so entries appear in CMU running logs under
 * /var/log/running_log/ (/data/log/syslog-ng.conf) without
 * writing to persistent error_logs (LOG_ERR+).
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <syslog.h>
#include <time.h>
#include <unistd.h>

#define EXPORT __attribute__((visibility("default")))
#define ZERO_STREAK_WINDOW_SEC 10
#define NORMAL_BOOT_REMAP_AFTER 4U
#define NORMAL_RUNTIME_REMAP_AFTER 15U

typedef void (*mode_resp_cb)(void *conn, short status, void *user);
typedef int (*mode_resp_enable_fn)(void *conn, int enable,
                                   mode_resp_cb cb, void *user);

struct lvds_video_tune {
    unsigned int preemp;
    unsigned int eqtune;
    unsigned int boost;
    unsigned int hpftune;
};

typedef void (*video_tuning_async_cb)(void *conn, int result, void *user);
typedef int (*set_video_tuning_fn)(void *conn,
                                   const struct lvds_video_tune *tune,
                                   int *err_out,
                                   video_tuning_async_cb cb,
                                   void *user);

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
    int missing_cb_logged;
};

static const char *const kClientSo = "/jci/lib/libjcilvds_client.so";
static const char *const kSystemSo = "/jci/system/svcjciblmsystem.so";
static const char *const kSetVideoTuningSym = "LVDS_SetVideoTuning";
static const char *const kGpioExportPath = "/sys/class/gpio/export";
static const char *const kGpioUnexportPath = "/sys/class/gpio/unexport";
static const char *const kDiagPinNum = "130";
static const char *const kDiagPinDirPath =
    "/sys/class/gpio/LVDS Line Diagnostics/direction";
static const char *const kDiagPinValPath =
    "/sys/class/gpio/LVDS Line Diagnostics/value";
static const char *const kDiagPinAltDirPath =
    "/sys/class/gpio/gpio130/direction";
static const char *const kDiagPinAltValPath =
    "/sys/class/gpio/gpio130/value";
static const char *const kTuneNvramPaths[4] = {
    "/sys/class/nvram/nv-config/keys/tuneLvds_preemp",
    "/sys/class/nvram/nv-config/keys/tuneLvds_eqtune",
    "/sys/class/nvram/nv-config/keys/tuneLvds_boost",
    "/sys/class/nvram/nv-config/keys/tuneLvds_hpftune"
};
/* OEM defaults from LVDS_getTuneValueNVRAM() in 74.00.324A lvds_service. */
static const unsigned int kTuneNvramDefaults[4] = { 0U, 0U, 1U, 1U };
/* Bitfield upper bounds from LVDS_SetSerPreEmphasis (& 0x0f) and LVDS_SetDeserEqualizer (& 0x0f, & 0x01, & 0x03). */
static const unsigned int kTuneNvramMax[4] = { 15U, 15U, 1U, 3U };

static int g_in_system;
static int g_normal_confirmed;
static int g_runtime_settle_active;
static void *g_set_video_tuning;
static int g_set_video_tuning_missing_logged;
static struct mode_resp_hook g_normal_hook;

static void normal_mode_resp_wrapper(void *conn, short status, void *user);
static void extend_mode_resp_wrapper(void *conn, short status, void *user);
static void sleep_mode_resp_wrapper(void *conn, short status, void *user);

EXPORT int LVDS_NormalModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_ExtendModeResp_enable(void *conn, int enable,
                                      mode_resp_cb cb, void *user);
EXPORT int LVDS_SleepModeResp_enable(void *conn, int enable,
                                     mode_resp_cb cb, void *user);

static void log_line(int priority, const char *format, ...)
{
    char msg[256];
    va_list args;

    va_start(args, format);
    vsnprintf(msg, sizeof(msg), format, args);
    va_end(args);
    /* Never call openlog()/closelog(): system_mazda_my14 owns process syslog state. */
    syslog(priority, "lvds-handshake-fix: %s", msg);
}

static void *find_client_symbol(const char *symbol, void *self)
{
    void *found;
    void *handle;

    found = dlsym(RTLD_NEXT, symbol);
    if (found == NULL || found == self) {
        found = NULL;
        handle = dlopen(kClientSo, RTLD_NOW | RTLD_NOLOAD);
        if (handle != NULL) {
            found = dlsym(handle, symbol);
            if (found == self)
                found = NULL;
            dlclose(handle);
        }
    }
    return found;
}

static mode_resp_enable_fn find_original(struct mode_resp_hook *hook, void *self)
{
    void *found = __atomic_load_n(&hook->real, __ATOMIC_ACQUIRE);

    if (found != NULL)
        return (mode_resp_enable_fn)found;
    found = find_client_symbol(hook->symbol, self);
    if (found != NULL)
        __atomic_store_n(&hook->real, found, __ATOMIC_RELEASE);
    return (mode_resp_enable_fn)found;
}

static set_video_tuning_fn find_set_video_tuning(void)
{
    void *found = __atomic_load_n(&g_set_video_tuning, __ATOMIC_ACQUIRE);

    if (found != NULL)
        return (set_video_tuning_fn)found;
    found = find_client_symbol(kSetVideoTuningSym, NULL);
    if (found != NULL)
        __atomic_store_n(&g_set_video_tuning, found, __ATOMIC_RELEASE);
    return (set_video_tuning_fn)found;
}

static int write_sysfs_str(const char *path, const char *val)
{
    int fd;
    size_t len;
    ssize_t wrote;
    int saved_errno;

    fd = open(path, O_WRONLY);
    if (fd < 0)
        return -1;
    len = strlen(val);
    wrote = write(fd, val, len);
    saved_errno = (wrote < 0) ? errno : EIO;
    close(fd);
    if (wrote != (ssize_t)len) {
        errno = saved_errno;
        return -1;
    }
    return 0;
}

static int read_sysfs_char(const char *path, char *out)
{
    int fd;
    char ch;
    ssize_t n;
    int saved_errno;

    fd = open(path, O_RDONLY);
    if (fd < 0)
        return -1;
    n = read(fd, &ch, 1);
    saved_errno = (n < 0) ? errno : EIO;
    close(fd);
    if (n != 1) {
        errno = saved_errno;
        return -1;
    }
    *out = ch;
    return 0;
}

static int probe_diag_pin(const char **dir_out, const char **val_out,
                          char *ch_out, int *missing_out)
{
    int primary_enoent;

    if (read_sysfs_char(kDiagPinValPath, ch_out) == 0) {
        *dir_out = kDiagPinDirPath;
        *val_out = kDiagPinValPath;
        return 0;
    }
    primary_enoent = (errno == ENOENT);
    if (read_sysfs_char(kDiagPinAltValPath, ch_out) == 0) {
        *dir_out = kDiagPinAltDirPath;
        *val_out = kDiagPinAltValPath;
        return 0;
    }
    if (missing_out != NULL)
        *missing_out = (primary_enoent && errno == ENOENT);
    return -1;
}

/*
 * Pull GPIO 130 ("LVDS Line Diagnostics") back low if lvds_service left it
 * high after a >=5 s No-INT outage (e.g., aftermarket 360 camera takeover).
 * Returns 1 if the pin was high and cleared, 0 otherwise.
 */
static int clear_line_diag_pin(void)
{
    const char *dir_path = NULL;
    const char *val_path = NULL;
    int exported = 0;
    int missing = 0;
    char ch = '\0';

    if (probe_diag_pin(&dir_path, &val_path, &ch, &missing) != 0) {
        if (!missing)
            return 0;
        if (write_sysfs_str(kGpioExportPath, kDiagPinNum) == 0) {
            exported = 1;
        } else if (errno != EBUSY) {
            return 0;
        }
        if (probe_diag_pin(&dir_path, &val_path, &ch, NULL) != 0) {
            if (exported)
                (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
            return 0;
        }
    }

    if (ch != '1') {
        if (exported)
            (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
        return 0;
    }

    /* Direction may already be fixed/out; ignore direction write errors. */
    (void)write_sysfs_str(dir_path, "out");
    if (write_sysfs_str(val_path, "0") == 0) {
        log_line(LOG_INFO, "cleared LVDS Line Diagnostics pin (1 -> 0)");
        if (exported)
            (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
        return 1;
    }

    log_line(LOG_WARNING, "failed to clear LVDS Line Diagnostics pin");
    if (exported)
        (void)write_sysfs_str(kGpioUnexportPath, kDiagPinNum);
    return 0;
}

static int is_ascii_ws(char c)
{
    return c == ' ' || c == '\t' || c == '\r' || c == '\n';
}

static unsigned int read_nvram_uint(const char *path, unsigned int fallback,
                                    unsigned int max_val)
{
    int fd;
    char buf[32];
    ssize_t n;
    const char *p;
    char *end = NULL;
    unsigned long val;

    fd = open(path, O_RDONLY);
    if (fd < 0)
        return fallback;
    n = read(fd, buf, sizeof(buf) - 1);
    close(fd);
    if (n <= 0)
        return fallback;
    buf[n] = '\0';
    p = buf;
    while (is_ascii_ws(*p))
        p++;
    if (*p < '0' || *p > '9')
        return fallback;
    errno = 0;
    val = strtoul(p, &end, 10);
    if (errno != 0 || end == p || val > max_val)
        return fallback;
    while (is_ascii_ws(*end))
        end++;
    if (*end != '\0')
        return fallback;
    return (unsigned int)val;
}

static void apply_video_tuning(void *conn)
{
    set_video_tuning_fn fn;
    struct lvds_video_tune tune;
    int err = 0;
    int rc;

    if (conn == NULL)
        return;
    fn = find_set_video_tuning();
    if (fn == NULL) {
        if (!__atomic_exchange_n(&g_set_video_tuning_missing_logged, 1,
                                 __ATOMIC_ACQ_REL)) {
            log_line(LOG_WARNING, "LVDS_SetVideoTuning not found");
        }
        return;
    }

    tune.preemp = read_nvram_uint(kTuneNvramPaths[0], kTuneNvramDefaults[0],
                                  kTuneNvramMax[0]);
    tune.eqtune = read_nvram_uint(kTuneNvramPaths[1], kTuneNvramDefaults[1],
                                  kTuneNvramMax[1]);
    tune.boost = read_nvram_uint(kTuneNvramPaths[2], kTuneNvramDefaults[2],
                                 kTuneNvramMax[2]);
    tune.hpftune = read_nvram_uint(kTuneNvramPaths[3], kTuneNvramDefaults[3],
                                   kTuneNvramMax[3]);

    rc = fn(conn, &tune, &err, NULL, NULL);
    if (rc == 0) {
        log_line(LOG_INFO,
                 "applied LVDS video tuning (preemp=%u eqtune=%u boost=%u hpftune=%u)",
                 tune.preemp, tune.eqtune, tune.boost, tune.hpftune);
    } else {
        log_line(LOG_WARNING, "LVDS_SetVideoTuning failed (rc=%d)", rc);
    }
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

static int is_streak_expired(const struct mode_resp_hook *hook, long now)
{
    return hook->last_zero_time != 0 &&
           (now < hook->last_zero_time ||
            (now - hook->last_zero_time) > ZERO_STREAK_WINDOW_SEC);
}

static void reset_normal_state(void)
{
    g_normal_hook.zero_streak = 0;
    g_normal_hook.last_zero_time = 0;
    g_normal_confirmed = 0;
    g_runtime_settle_active = 0;
}

static int dispatch_mode_resp(struct mode_resp_hook *hook,
                              unsigned int remap_after,
                              void *conn, short status, void *user)
{
    mode_resp_cb cb = (mode_resp_cb)__atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE);
    int remapped = 0;

    if (cb == NULL) {
        if (!__atomic_exchange_n(&hook->missing_cb_logged, 1, __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "%s callback missing (status %d)",
                     hook->label, (int)status);
        return 0;
    }
    if (status != 0) {
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        cb(conn, status, user);
        return 0;
    }

    long now = (long)time(NULL);

    if (is_streak_expired(hook, now)) {
        hook->zero_streak = 0;
    }
    hook->zero_streak++;
    hook->last_zero_time = now;

    if (hook->zero_streak >= remap_after) {
        log_line(LOG_INFO, "%s status 0 -> 1 (streak %u)",
                 hook->label, hook->zero_streak);
        hook->zero_streak = 0;
        hook->last_zero_time = 0;
        status = 1;
        remapped = 1;
    }
    cb(conn, status, user);
    return remapped;
}

static int enable_mode_resp(struct mode_resp_hook *hook, void *self,
                            void *conn, int enable,
                            mode_resp_cb cb, void *user)
{
    mode_resp_enable_fn real;

    real = find_original(hook, self);
    if (real == NULL) {
        if (!__atomic_exchange_n(&hook->missing_logged, 1, __ATOMIC_ACQ_REL))
            log_line(LOG_WARNING, "original %s not found", hook->symbol);
        return -1;
    }
    if (in_system_service() && cb != NULL && cb != hook->wrapper) {
        if (enable != 0) {
            if (hook == &g_normal_hook) {
                reset_normal_state();
            } else {
                hook->zero_streak = 0;
                hook->last_zero_time = 0;
            }
            __atomic_store_n(&hook->real_cb, (void *)cb, __ATOMIC_RELEASE);
            log_line(LOG_INFO, "hooked %s", hook->label);
            return real(conn, enable, hook->wrapper, user);
        }
        if ((void *)cb == __atomic_load_n(&hook->real_cb, __ATOMIC_ACQUIRE))
            return real(conn, enable, hook->wrapper, user);
    }
    return real(conn, enable, cb, user);
}

static struct mode_resp_hook g_normal_hook = {
    "LVDS_NormalModeResp_enable", "NormalModeResp",
    normal_mode_resp_wrapper, NORMAL_BOOT_REMAP_AFTER, NULL, NULL, 0, 0, 0, 0
};
static struct mode_resp_hook g_extend_hook = {
    "LVDS_ExtendModeResp_enable", "ExtendModeResp",
    extend_mode_resp_wrapper, 1, NULL, NULL, 0, 0, 0, 0
};
static struct mode_resp_hook g_sleep_hook = {
    "LVDS_SleepModeResp_enable", "SleepModeResp",
    sleep_mode_resp_wrapper, 3, NULL, NULL, 0, 0, 0, 0
};

static void normal_mode_resp_wrapper(void *conn, short status, void *user)
{
    unsigned int remap_after = g_normal_hook.remap_after;
    int diag_cleared = 0;
    int remapped;

    if (status != 0) {
        (void)clear_line_diag_pin();
        g_normal_confirmed = 1;
        g_runtime_settle_active = 0;
        (void)dispatch_mode_resp(&g_normal_hook, remap_after, conn, status, user);
        return;
    }

    if (g_normal_hook.zero_streak == 0 ||
        is_streak_expired(&g_normal_hook, (long)time(NULL))) {
        g_runtime_settle_active = 0;
        diag_cleared = clear_line_diag_pin();
    }

    if (diag_cleared || g_normal_confirmed)
        g_runtime_settle_active = 1;
    if (g_runtime_settle_active)
        remap_after = NORMAL_RUNTIME_REMAP_AFTER;

    remapped = dispatch_mode_resp(&g_normal_hook, remap_after, conn, status, user);
    if (remapped) {
        g_normal_confirmed = 1;
        g_runtime_settle_active = 0;
        (void)clear_line_diag_pin();
        /*
         * DisplayStateManager has now marked STATE_NORMAL and stopped calling
         * LVDS_SetNormalMode_svc (which calls init_pque), so SetRegisters_Id
         * queued by LVDS_SetVideoTuning will not be flushed.
         */
        apply_video_tuning(conn);
    }
}

static void extend_mode_resp_wrapper(void *conn, short status, void *user)
{
    reset_normal_state();
    (void)dispatch_mode_resp(&g_extend_hook, g_extend_hook.remap_after,
                             conn, status, user);
}

static void sleep_mode_resp_wrapper(void *conn, short status, void *user)
{
    reset_normal_state();
    (void)dispatch_mode_resp(&g_sleep_hook, g_sleep_hook.remap_after,
                             conn, status, user);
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
