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
        printf("ret_disable_other mode=%s ret=%d\n",
               tests[i].name,
               tests[i].enable((void *)0x11, 0, other_cb, tests[i].user));
        printf("ret_disable_self mode=%s ret=%d\n",
               tests[i].name,
               tests[i].enable((void *)0x11, 0, tests[i].cb, tests[i].user));
    }
}
#else
/* launcher <service.so>: dlopen without RTLD_GLOBAL, like sm_svclauncher.
 * launcher direct [client.so]: call the interposed symbol with no client loaded,
 * then again once the client has been loaded. launcher idle: never call it. */
#include <string.h>
typedef int (*enable_fn)(void *, int, resp_cb, void *);

static void dummy_cb(void *conn, short status, void *user)
{
    (void)conn;
    (void)status;
    (void)user;
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IONBF, 0);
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
    void *service = dlopen(argv[1], RTLD_NOW);
    if (service == NULL) {
        printf("dlopen: %s\n", dlerror());
        return 2;
    }
    ((void (*)(void))dlsym(service, "service_start"))();
    return 0;
}
#endif
