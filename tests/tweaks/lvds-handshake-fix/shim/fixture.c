/* Stand-ins for the Mazda files in tests/tweaks/lvds-handshake-fix/shim/run.sh.
 * CLIENT: libjcilvds_client.so; SERVICE: svcjciblmsystem.so; default: launcher. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

typedef void (*resp_cb)(void *conn, short status, void *user);

#if defined(CLIENT)
struct resp_slot {
    void *conn;
    resp_cb cb;
    void *user;
};

static struct resp_slot g_slots[3];

static int handle_enable(int slot, const char *name,
                         void *conn, int enable, resp_cb cb, void *user)
{
    struct resp_slot *s = &g_slots[slot];

    printf("real_enable mode=%s conn=%p enable=%d user=%p cb_nonnull=%d\n",
           name, conn, enable, user, cb != NULL ? 1 : 0);
    if (enable != 0) {
        s->conn = conn;
        s->cb = cb;
        s->user = user;
        return 7;
    }
    printf("unregistered_match mode=%s match=%d\n",
           name, (cb != NULL && s->cb == cb) ? 1 : 0);
    if (s->cb == cb) {
        s->conn = NULL;
        s->cb = NULL;
        s->user = NULL;
    }
    return 8;
}

int LVDS_NormalModeResp_enable(void *conn, int enable, resp_cb cb, void *user)
{
    return handle_enable(0, "normal", conn, enable, cb, user);
}

int LVDS_ExtendModeResp_enable(void *conn, int enable, resp_cb cb, void *user)
{
    return handle_enable(1, "extend", conn, enable, cb, user);
}

int LVDS_SleepModeResp_enable(void *conn, int enable, resp_cb cb, void *user)
{
    return handle_enable(2, "sleep", conn, enable, cb, user);
}

#if !defined(NO_HDCP_MODE)
typedef void (*hdcp_mode_cb)(void *conn, unsigned int status, void *user);

int LVDS_SetHdcpMode(void *conn, unsigned int mode,
                     hdcp_mode_cb cb, void *user)
{
    const char *rc_env = getenv("TEST_HDCP_RC");

    printf("real_set_hdcp_mode conn=%p mode=%u cb_null=%d user_null=%d\n",
           conn, mode, cb == NULL ? 1 : 0, user == NULL ? 1 : 0);
    return (rc_env != NULL && rc_env[0] != '\0') ? atoi(rc_env) : 0;
}
#endif

void fire_resp(int slot, short status)
{
    if (slot >= 0 && slot < 3 && g_slots[slot].cb != NULL)
        g_slots[slot].cb(g_slots[slot].conn, status, g_slots[slot].user);
}
#elif defined(SERVICE)
typedef int (*enable_fn)(void *conn, int enable, resp_cb cb, void *user);

int LVDS_NormalModeResp_enable(void *conn, int enable, resp_cb cb, void *user);
int LVDS_ExtendModeResp_enable(void *conn, int enable, resp_cb cb, void *user);
int LVDS_SleepModeResp_enable(void *conn, int enable, resp_cb cb, void *user);
void fire_resp(int slot, short status);

static void normal_cb(void *conn, short status, void *user)
{
    printf("service_cb mode=normal conn=%p status=%d user=%p\n",
           conn, (int)status, user);
}

static void extend_cb(void *conn, short status, void *user)
{
    printf("service_cb mode=extend conn=%p status=%d user=%p\n",
           conn, (int)status, user);
}

static void sleep_cb(void *conn, short status, void *user)
{
    printf("service_cb mode=sleep conn=%p status=%d user=%p\n",
           conn, (int)status, user);
}

static void other_cb(void *conn, short status, void *user)
{
    printf("other_cb conn=%p status=%d user=%p\n", conn, (int)status, user);
}

struct mode_test {
    int slot;
    const char *name;
    enable_fn enable;
    resp_cb cb;
    void *user;
    unsigned int transient_zeros;
    unsigned int loop_zeros;
};

static void fire_zeros(int slot, unsigned int count)
{
    unsigned int i;

    for (i = 0; i < count; i++)
        fire_resp(slot, 0);
}

void service_start(void)
{
    static const struct mode_test tests[3] = {
        { 0, "normal", LVDS_NormalModeResp_enable, normal_cb, (void *)0x44, 3, 4 },
        { 1, "extend", LVDS_ExtendModeResp_enable, extend_cb, (void *)0x55, 0, 1 },
        { 2, "sleep",  LVDS_SleepModeResp_enable,  sleep_cb,  (void *)0x66, 2, 3 }
    };
    int i;

    for (i = 0; i < 3; i++) {
        printf("ret_enable mode=%s ret=%d\n",
               tests[i].name,
               tests[i].enable((void *)0x11, 1, tests[i].cb, tests[i].user));
        if (tests[i].transient_zeros > 0) {
            /* Transient failure recovery: fewer zeros than threshold, then 1. */
            fire_zeros(tests[i].slot, tests[i].transient_zeros);
            fire_resp(tests[i].slot, 1);
            /* Stuck loop: threshold consecutive zeros ending in remap 0 -> 1. */
            fire_zeros(tests[i].slot, tests[i].loop_zeros);
        } else {
            /* Immediate remap mode: 1st zero remaps, followed by real 1. */
            fire_zeros(tests[i].slot, tests[i].loop_zeros);
            fire_resp(tests[i].slot, 1);
        }
        if (tests[i].slot == 0) {
            /* Subsequent failure after confirmation remaps on 1st zero without spamming HDCP. */
            fire_zeros(0, 1);
        }
        printf("ret_disable_other mode=%s ret=%d\n",
               tests[i].name,
               tests[i].enable((void *)0x11, 0, other_cb, tests[i].user));
        printf("ret_disable_self mode=%s ret=%d\n",
               tests[i].name,
               tests[i].enable((void *)0x11, 0, tests[i].cb, tests[i].user));
    }
}

extern void test_clock_set(long sec);
extern void test_sysfs_reset(void);
extern void test_sysfs_set_gpio(int primary_mode, int alt_mode,
                                int export_mode, int write_fail);
extern void test_sysfs_set_hdcp(const char *val, int write_fail);

void service_clock_test(void)
{
    test_sysfs_reset();
    printf("clock_phase=reset_on_success\n");
    test_clock_set(1000);
    LVDS_NormalModeResp_enable((void *)0x11, 1, normal_cb, (void *)0x44);
    LVDS_ExtendModeResp_enable((void *)0x11, 1, extend_cb, (void *)0x55);
    LVDS_SleepModeResp_enable((void *)0x11, 1, sleep_cb, (void *)0x66);
    fire_zeros(0, 3);
    fire_resp(0, 1);
    fire_zeros(0, 3);

    /* ExtendModeResp <10 s after 3 zeros must reset zero_streak. */
    printf("clock_phase=extend_resets_streak_fast\n");
    test_clock_set(1002);
    fire_resp(1, 0);
    test_clock_set(1003);
    fire_zeros(0, 3);
    printf("clock_marker=extend_before_4th\n");
    fire_zeros(0, 1);

    /* SleepModeResp must reset zero_streak (after real status=1 restores 4U). */
    printf("clock_phase=sleep_resets_streak\n");
    fire_resp(0, 1);
    test_clock_set(1004);
    fire_zeros(0, 3);
    test_clock_set(1005);
    fire_resp(2, 1);
    fire_zeros(0, 3);
    printf("clock_marker=sleep_before_4th\n");
    fire_zeros(0, 1);

    /* Gap > 10 s resets zero_streak (after real status=1 restores 4U). */
    printf("clock_phase=gap_timeout\n");
    fire_resp(0, 1);
    test_clock_set(1100);
    fire_zeros(0, 3);
    test_clock_set(1111);
    fire_zeros(0, 3);
    printf("clock_marker=gap_before_4th\n");
    fire_zeros(0, 1);

    /* Backwards clock jump resets zero_streak (after real status=1 restores 4U). */
    printf("clock_phase=clock_backwards\n");
    fire_resp(0, 1);
    test_clock_set(2000);
    fire_zeros(0, 3);
    test_clock_set(1990);
    fire_zeros(0, 3);
    printf("clock_marker=backwards_before_4th\n");
    fire_zeros(0, 1);

    /* Confirmed aftermarket state stays at 1U across ExtendMode and >10 s gap,
     * and resets back to 4U when a real status != 0 arrives. */
    printf("clock_phase=confirmed_fast_then_reset\n");
    fire_resp(1, 0);
    test_clock_set(2020);
    fire_zeros(0, 1);
    printf("clock_marker=after_confirmed_fast\n");
    fire_resp(0, 1);
    fire_zeros(0, 3);
    printf("clock_marker=reset_before_4th\n");
    fire_zeros(0, 1);

    LVDS_SleepModeResp_enable((void *)0x11, 0, sleep_cb, (void *)0x66);
    LVDS_ExtendModeResp_enable((void *)0x11, 0, extend_cb, (void *)0x55);
    LVDS_NormalModeResp_enable((void *)0x11, 0, normal_cb, (void *)0x44);
}

void service_recovery_test(void)
{
    test_sysfs_reset();
    test_clock_set(1000);
    LVDS_NormalModeResp_enable((void *)0x11, 1, normal_cb, (void *)0x44);

    /* Healthy display (status == 1) must NOT touch HDCP or GPIO 130. */
    printf("recovery_phase=healthy_no_hdcp_change\n");
    test_sysfs_set_hdcp("enable\n", 0);
    test_sysfs_set_gpio(2, 0, 0, 0);
    fire_resp(0, 1);

    /* Remap with lvds_hdcp_mode=enable writes disable\n and calls LVDS_SetHdcpMode(0). */
    printf("recovery_phase=hdcp_disable_on_remap\n");
    test_sysfs_set_gpio(0, 0, 0, 0);
    fire_zeros(0, 4);

    /* Second remap (1U after confirmation) with lvds_hdcp_mode already disable does not write or call D-Bus again. */
    printf("recovery_phase=hdcp_already_disabled\n");
    fire_zeros(0, 1);

    /* If something re-enabled lvds_hdcp_mode, next remap disables it and calls D-Bus again. */
    printf("recovery_phase=hdcp_reenabled_recovers\n");
    test_sysfs_set_hdcp("enable\n", 0);
    fire_zeros(0, 1);

    /* HDCP write failure logs warning without breaking remap. */
    printf("recovery_phase=hdcp_write_fail\n");
    test_sysfs_set_hdcp("enable\n", 1);
    fire_zeros(0, 1);

    /* HDCP read failure logs warning with errno without breaking remap. */
    printf("recovery_phase=hdcp_read_fail\n");
    test_sysfs_set_hdcp(NULL, 0);
    fire_zeros(0, 1);

    /* Primary GPIO '1' cleared without export. */
    printf("recovery_phase=gpio_primary\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(2, 0, 0, 0);
    fire_zeros(0, 1);

    /* Alternate gpio130 already exported clears without calling export/unexport. */
    printf("recovery_phase=gpio_alt_already_exported\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(0, 2, 0, 0);
    fire_zeros(0, 1);

    /* Both missing: export exposes gpio130, clears it, and unexports. */
    printf("recovery_phase=gpio_export_unexport\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(0, 0, 2, 0);
    fire_zeros(0, 1);

    /* Concurrent export EBUSY exposes gpio130, clears it, and does NOT unexport. */
    printf("recovery_phase=gpio_export_ebusy\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(0, 0, 3, 0);
    fire_zeros(0, 1);

    /* Empty EOF read must not inherit stale ENOENT or trigger export. */
    printf("recovery_phase=gpio_eof_no_export\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(3, 0, 1, 0);
    fire_zeros(0, 1);

    /* GPIO write failure logs warning without breaking remap. */
    printf("recovery_phase=gpio_write_fail\n");
    test_sysfs_reset();
    test_sysfs_set_gpio(2, 0, 0, 1);
    fire_zeros(0, 1);

    LVDS_NormalModeResp_enable((void *)0x11, 0, normal_cb, (void *)0x44);
}
#else
/* launcher <service.so>: dlopen without RTLD_GLOBAL, like sm_svclauncher.
 * launcher direct [client.so]: call the interposed symbol with no client loaded,
 * then again once the client has been loaded.
 * launcher clock <service.so>: exercise inter-failure gap & backwards-clock resets.
 * launcher recovery <service.so>: exercise in-memory /sys HDCP & GPIO paths.
 * launcher idle: never call it. */
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <string.h>
#include <syslog.h>
#include <time.h>
#include <unistd.h>
typedef int (*enable_fn)(void *, int, resp_cb, void *);
typedef time_t (*time_fn)(time_t *);
typedef int (*open_fn)(const char *, int, ...);
typedef ssize_t (*read_fn)(int, void *, size_t);
typedef ssize_t (*write_fn)(int, const void *, size_t);
typedef int (*close_fn)(int);

#define FAKE_FD_BASE 200
#define MAX_FAKE_FDS 16

enum fake_kind {
    FAKE_NONE = 0,
    FAKE_GPIO_EXPORT,
    FAKE_GPIO_UNEXPORT,
    FAKE_GPIO_PRIMARY_DIR,
    FAKE_GPIO_PRIMARY_VAL,
    FAKE_GPIO_ALT_DIR,
    FAKE_GPIO_ALT_VAL,
    FAKE_HDCP_NVRAM
};

struct fake_fd {
    enum fake_kind kind;
    size_t pos;
};

static struct fake_fd g_fake_fds[MAX_FAKE_FDS];
/* GPIO mode: 0=ENOENT, 1="0\n", 2="1\n", 3="" (EOF w/ stale ENOENT), 4=EACCES. */
static int g_gpio_primary_mode;
static int g_gpio_alt_mode;
/* Export mode: 0=ENOENT, 1=expose primary="1\n", 2=expose alt="1\n", 3=EBUSY + expose alt="1\n". */
static int g_gpio_export_mode;
static int g_gpio_write_fail;
static char g_hdcp_nvram_val[32];
static int g_hdcp_nvram_present;
static int g_hdcp_write_fail;

static const char *const kFakePrimaryDir =
    "/sys/class/gpio/LVDS Line Diagnostics/direction";
static const char *const kFakePrimaryVal =
    "/sys/class/gpio/LVDS Line Diagnostics/value";
static const char *const kFakeAltDir = "/sys/class/gpio/gpio130/direction";
static const char *const kFakeAltVal = "/sys/class/gpio/gpio130/value";
static const char *const kFakeHdcpPath =
    "/sys/class/nvram/nv-config/keys/lvds_hdcp_mode";

void test_sysfs_reset(void)
{
    memset(g_fake_fds, 0, sizeof(g_fake_fds));
    g_gpio_primary_mode = 0;
    g_gpio_alt_mode = 0;
    g_gpio_export_mode = 0;
    g_gpio_write_fail = 0;
    g_hdcp_nvram_val[0] = '\0';
    g_hdcp_nvram_present = 0;
    g_hdcp_write_fail = 0;
}

void test_sysfs_set_gpio(int primary_mode, int alt_mode,
                         int export_mode, int write_fail)
{
    g_gpio_primary_mode = primary_mode;
    g_gpio_alt_mode = alt_mode;
    g_gpio_export_mode = export_mode;
    g_gpio_write_fail = write_fail;
}

void test_sysfs_set_hdcp(const char *val, int write_fail)
{
    if (val == NULL) {
        g_hdcp_nvram_present = 0;
        g_hdcp_nvram_val[0] = '\0';
    } else {
        g_hdcp_nvram_present = 1;
        snprintf(g_hdcp_nvram_val, sizeof(g_hdcp_nvram_val), "%s", val);
    }
    g_hdcp_write_fail = write_fail;
}

static int alloc_fake_fd(enum fake_kind kind)
{
    int i;

    for (i = 0; i < MAX_FAKE_FDS; i++) {
        if (g_fake_fds[i].kind == FAKE_NONE) {
            g_fake_fds[i].kind = kind;
            g_fake_fds[i].pos = 0;
            return FAKE_FD_BASE + i;
        }
    }
    errno = EMFILE;
    return -1;
}

static int open_fake_gpio(enum fake_kind kind, int mode)
{
    if (mode == 0) {
        errno = ENOENT;
        return -1;
    }
    if (mode == 4) {
        errno = EACCES;
        return -1;
    }
    return alloc_fake_fd(kind);
}

int open(const char *pathname, int flags, ...)
{
    if (pathname != NULL && strncmp(pathname, "/sys/", 5) == 0) {
        if (strcmp(pathname, "/sys/class/gpio/export") == 0) {
            if (g_gpio_export_mode == 0) {
                errno = ENOENT;
                return -1;
            }
            return alloc_fake_fd(FAKE_GPIO_EXPORT);
        }
        if (strcmp(pathname, "/sys/class/gpio/unexport") == 0)
            return alloc_fake_fd(FAKE_GPIO_UNEXPORT);
        if (strcmp(pathname, kFakePrimaryDir) == 0)
            return open_fake_gpio(FAKE_GPIO_PRIMARY_DIR, g_gpio_primary_mode);
        if (strcmp(pathname, kFakePrimaryVal) == 0)
            return open_fake_gpio(FAKE_GPIO_PRIMARY_VAL, g_gpio_primary_mode);
        if (strcmp(pathname, kFakeAltDir) == 0)
            return open_fake_gpio(FAKE_GPIO_ALT_DIR, g_gpio_alt_mode);
        if (strcmp(pathname, kFakeAltVal) == 0)
            return open_fake_gpio(FAKE_GPIO_ALT_VAL, g_gpio_alt_mode);
        if (strcmp(pathname, kFakeHdcpPath) == 0) {
            if (!g_hdcp_nvram_present) {
                errno = ENOENT;
                return -1;
            }
            return alloc_fake_fd(FAKE_HDCP_NVRAM);
        }
        errno = ENOENT;
        return -1;
    }

    open_fn real_open = (open_fn)dlsym(RTLD_NEXT, "open");
    if (real_open == NULL) {
        errno = ENOSYS;
        return -1;
    }
    if ((flags & O_CREAT) != 0) {
        va_list ap;
        mode_t mode;

        va_start(ap, flags);
        mode = (mode_t)va_arg(ap, int);
        va_end(ap);
        return real_open(pathname, flags, mode);
    }
    return real_open(pathname, flags);
}

static ssize_t read_fake_buf(struct fake_fd *f, const char *data, int stale_enoent,
                             void *buf, size_t count)
{
    size_t len = strlen(data);
    size_t rem;

    if (f->pos >= len) {
        if (stale_enoent)
            errno = ENOENT;
        return 0;
    }
    rem = len - f->pos;
    if (rem > count)
        rem = count;
    memcpy(buf, data + f->pos, rem);
    f->pos += rem;
    return (ssize_t)rem;
}

static ssize_t read_fake_gpio(struct fake_fd *f, int mode, void *buf, size_t count)
{
    if (mode == 1)
        return read_fake_buf(f, "0\n", 0, buf, count);
    if (mode == 2)
        return read_fake_buf(f, "1\n", 0, buf, count);
    if (mode == 3)
        return read_fake_buf(f, "", 1, buf, count);
    errno = EIO;
    return -1;
}

ssize_t read(int fd, void *buf, size_t count)
{
    if (fd >= FAKE_FD_BASE && fd < FAKE_FD_BASE + MAX_FAKE_FDS) {
        struct fake_fd *f = &g_fake_fds[fd - FAKE_FD_BASE];

        if (f->kind == FAKE_GPIO_PRIMARY_VAL)
            return read_fake_gpio(f, g_gpio_primary_mode, buf, count);
        if (f->kind == FAKE_GPIO_ALT_VAL)
            return read_fake_gpio(f, g_gpio_alt_mode, buf, count);
        if (f->kind == FAKE_HDCP_NVRAM && g_hdcp_nvram_present)
            return read_fake_buf(f, g_hdcp_nvram_val, 0, buf, count);
        errno = EBADF;
        return -1;
    }

    read_fn real_read = (read_fn)dlsym(RTLD_NEXT, "read");
    if (real_read == NULL) {
        errno = ENOSYS;
        return -1;
    }
    return real_read(fd, buf, count);
}

ssize_t write(int fd, const void *buf, size_t count)
{
    if (fd >= FAKE_FD_BASE && fd < FAKE_FD_BASE + MAX_FAKE_FDS) {
        struct fake_fd *f = &g_fake_fds[fd - FAKE_FD_BASE];
        const char *s = (const char *)buf;

        if (f->kind == FAKE_GPIO_EXPORT) {
            printf("sysfs_gpio_export=%.*s mode=%d\n", (int)count, s, g_gpio_export_mode);
            if (g_gpio_export_mode == 1) {
                g_gpio_primary_mode = 2;
                return (ssize_t)count;
            }
            if (g_gpio_export_mode == 2) {
                g_gpio_alt_mode = 2;
                return (ssize_t)count;
            }
            if (g_gpio_export_mode == 3) {
                g_gpio_alt_mode = 2;
                errno = EBUSY;
                return -1;
            }
            errno = ENOENT;
            return -1;
        }
        if (f->kind == FAKE_GPIO_UNEXPORT) {
            printf("sysfs_gpio_unexport=%.*s\n", (int)count, s);
            return (ssize_t)count;
        }
        if (f->kind == FAKE_GPIO_PRIMARY_DIR || f->kind == FAKE_GPIO_ALT_DIR)
            return (ssize_t)count;
        if (f->kind == FAKE_GPIO_PRIMARY_VAL || f->kind == FAKE_GPIO_ALT_VAL) {
            const char *name = (f->kind == FAKE_GPIO_PRIMARY_VAL)
                ? "LVDS Line Diagnostics/value"
                : "gpio130/value";
            if (g_gpio_write_fail) {
                errno = EACCES;
                return -1;
            }
            printf("sysfs_gpio_write path=%s val=%.*s\n", name, (int)count, s);
            if (count > 0 && s[0] == '0') {
                if (f->kind == FAKE_GPIO_PRIMARY_VAL)
                    g_gpio_primary_mode = 1;
                else
                    g_gpio_alt_mode = 1;
            }
            return (ssize_t)count;
        }
        if (f->kind == FAKE_HDCP_NVRAM) {
            size_t copy_len;

            if (g_hdcp_write_fail) {
                errno = EACCES;
                return -1;
            }
            copy_len = count < sizeof(g_hdcp_nvram_val) - 1
                ? count : sizeof(g_hdcp_nvram_val) - 1;
            memcpy(g_hdcp_nvram_val, s, copy_len);
            g_hdcp_nvram_val[copy_len] = '\0';
            while (copy_len > 0 && (g_hdcp_nvram_val[copy_len - 1] == '\n' ||
                                    g_hdcp_nvram_val[copy_len - 1] == '\r')) {
                copy_len--;
            }
            printf("sysfs_hdcp_write val=%.*s\n", (int)copy_len, g_hdcp_nvram_val);
            return (ssize_t)count;
        }
        errno = EBADF;
        return -1;
    }

    write_fn real_write = (write_fn)dlsym(RTLD_NEXT, "write");
    if (real_write == NULL) {
        errno = ENOSYS;
        return -1;
    }
    return real_write(fd, buf, count);
}

int close(int fd)
{
    if (fd >= FAKE_FD_BASE && fd < FAKE_FD_BASE + MAX_FAKE_FDS) {
        g_fake_fds[fd - FAKE_FD_BASE].kind = FAKE_NONE;
        return 0;
    }

    close_fn real_close = (close_fn)dlsym(RTLD_NEXT, "close");
    if (real_close == NULL) {
        errno = ENOSYS;
        return -1;
    }
    return real_close(fd);
}

static time_t g_fake_time = 1000;

void test_clock_set(long sec)
{
    g_fake_time = (time_t)sec;
}

time_t time(time_t *t)
{
    const char *fake = getenv("TEST_FAKE_CLOCK");
    if (fake != NULL && strcmp(fake, "1") == 0) {
        if (t != NULL)
            *t = g_fake_time;
        return g_fake_time;
    }
    time_fn real_time = (time_fn)dlsym(RTLD_NEXT, "time");
    if (real_time != NULL)
        return real_time(t);
    if (t != NULL)
        *t = 0;
    return 0;
}

static void emit_syslog(int priority, const char *fmt, va_list ap)
{
    char buf[512];
    const char *lvl;

    vsnprintf(buf, sizeof(buf), fmt, ap);
    if (priority == LOG_INFO)
        lvl = "info";
    else if (priority == LOG_WARNING)
        lvl = "warn";
    else
        lvl = "other";
    printf("syslog[%s]: %s\n", lvl, buf);
}

void syslog(int priority, const char *fmt, ...)
{
    va_list ap;

    va_start(ap, fmt);
    emit_syslog(priority, fmt, ap);
    va_end(ap);
}

void __syslog_chk(int priority, int flag, const char *fmt, ...)
{
    va_list ap;

    (void)flag;
    va_start(ap, fmt);
    emit_syslog(priority, fmt, ap);
    va_end(ap);
}

static void dummy_cb(void *conn, short status, void *user)
{
    (void)conn;
    (void)status;
    (void)user;
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IONBF, 0);
    if (argc < 2)
        return 1;
    if (strcmp(argv[1], "idle") == 0)
        return 0;
    if (strcmp(argv[1], "direct") == 0) {
        enable_fn fn = (enable_fn)dlsym(RTLD_DEFAULT, "LVDS_NormalModeResp_enable");
        if (fn == NULL)
            return 3;
        printf("ret=%d\n", fn((void *)0x11, 1, dummy_cb, (void *)0x22));
        if (argc > 2 && dlopen(argv[2], RTLD_NOW) == NULL)
            return 4;
        printf("ret=%d\n", fn((void *)0x11, 1, dummy_cb, (void *)0x22));
        return 0;
    }
    if (strcmp(argv[1], "clock") == 0) {
        void *service = argc > 2 ? dlopen(argv[2], RTLD_NOW) : NULL;
        if (service == NULL) {
            printf("dlopen: %s\n", dlerror());
            return 2;
        }
        ((void (*)(void))dlsym(service, "service_clock_test"))();
        return 0;
    }
    if (strcmp(argv[1], "recovery") == 0) {
        void *service = argc > 2 ? dlopen(argv[2], RTLD_NOW) : NULL;
        if (service == NULL) {
            printf("dlopen: %s\n", dlerror());
            return 2;
        }
        ((void (*)(void))dlsym(service, "service_recovery_test"))();
        return 0;
    }
    void *service = dlopen(argv[1], RTLD_NOW);
    if (service == NULL) {
        printf("dlopen: %s\n", dlerror());
        return 2;
    }
    ((void (*)(void))dlsym(service, "service_start"))();
    return 0;
}
#endif
