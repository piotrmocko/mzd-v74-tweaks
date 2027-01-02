#include <stdio.h>
#include <time.h>

#define EARLIEST 1659312000LL
#define LATEST 2147483647LL

/* The CMU's Linux clock starts at 1970; the RTC has the real UTC. 0 makes every certificate "not yet valid". */
time_t __wrap_time(time_t *out)
{
    long long now = 0;
    FILE *rtc = fopen("/sys/class/rtc/rtc0/since_epoch", "r");
    if (rtc) {
        if (fscanf(rtc, "%lld", &now) != 1 || now < EARLIEST || now > LATEST)
            now = 0;
        fclose(rtc);
    }
    if (out)
        *out = (time_t)now;
    return (time_t)now;
}
