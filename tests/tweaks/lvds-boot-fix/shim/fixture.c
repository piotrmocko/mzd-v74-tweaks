/* Stand-ins for the Mazda files in tests/tweaks/lvds-boot-fix/shim/run.sh.
 * CLIENT: libjcilvds_client.so; SERVICE: svcjciblmsystem.so; default: launcher. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

typedef void (*resp_cb)(void *conn, short status, void *user);

#if defined(CLIENT)
static void *g_conn;
static resp_cb g_cb;
static void *g_user;

int LVDS_NormalModeResp_enable(void *conn, int enable, resp_cb cb, void *user)
{
    printf("real_enable conn=%p enable=%d user=%p cb_nonnull=%d\n",
           conn, enable, user, cb != NULL ? 1 : 0);
    if (enable != 0) {
        g_conn = conn;
        g_cb = cb;
        g_user = user;
        return 7;
    }
    printf("unregistered_match=%d\n", (cb != NULL && g_cb == cb) ? 1 : 0);
    if (g_cb == cb) {
        g_conn = NULL;
        g_cb = NULL;
        g_user = NULL;
    }
    return 8;
}

void fire_resp(short status)
{
    if (g_cb != NULL)
        g_cb(g_conn, status, g_user);
}
#elif defined(SERVICE)
int LVDS_NormalModeResp_enable(void *conn, int enable, resp_cb cb, void *user);
void fire_resp(short status);

static void my_cb(void *conn, short status, void *user)
{
    printf("service_cb conn=%p status=%d user=%p\n", conn, (int)status, user);
}

static void other_cb(void *conn, short status, void *user)
{
    printf("other_cb conn=%p status=%d user=%p\n", conn, (int)status, user);
}

void service_start(void)
{
    printf("ret_enable=%d\n",
           LVDS_NormalModeResp_enable((void *)0x11, 1, my_cb, (void *)0x44));
    fire_resp(0);
    fire_resp(1);
    printf("ret_disable_other=%d\n",
           LVDS_NormalModeResp_enable((void *)0x11, 0, other_cb, (void *)0x44));
    printf("ret_disable_self=%d\n",
           LVDS_NormalModeResp_enable((void *)0x11, 0, my_cb, (void *)0x44));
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
