# mzd-v74-tweaks — ฉบับ Mazda 2 (DJ/DL) สเปกไทย

ชุดนี้ดัดแปลงจาก [piotrmocko/mzd-v74-tweaks](https://github.com/piotrmocko/mzd-v74-tweaks) ให้เหมาะกับ
Mazda 2 ปี 2015–2023 ที่ใช้จอ MZD Connect Gen 1 (เช่น Mazda 2 ปี 2019 โซน 4A N / ADR)

> ⚠️ ใช้ด้วยความเสี่ยงของคุณเอง การแก้ไฟล์ระบบของเครื่องเล่นอาจกระทบการรับประกัน
> สคริปต์ทุกตัวตรวจ md5 ก่อนแก้ไฟล์ และจะไม่แก้อะไรเลยถ้าไฟล์ในรถไม่ตรงกับที่รู้จัก

## สิ่งที่เปลี่ยนจากต้นฉบับ

| ไฟล์ | การเปลี่ยนแปลง |
|---|---|
| `mazda2-check.sh` (ใหม่) | ตรวจความเข้ากันได้แบบ **อ่านอย่างเดียว** ไม่แก้อะไรในรถ: เวอร์ชันเฟิร์มแวร์/โซน, ชนิด HUD, ไฟล์ที่แต่ละ tweak จะแก้ตรงกับต้นฉบับหรือไม่, พื้นที่ว่างบน USB สำหรับ backup ถ้าไฟล์ในรถโซน 4A N ต่างจากต้นฉบับ (ยุโรป) จะคัดลอกไฟล์นั้นไว้ที่ `mazda2-originals/` เพื่อใช้พอร์ต tweak ต่อได้ |
| `launcher.sh` | เรียงลำดับใหม่: Check → Backup → Touchscreen → No More Disclaimer → Fuel Consumption → Android Auto และ **ตัด `hud-eu-region.sh` ออก** เพราะ Mazda 2 ใช้ HUD แบบแผ่นพับ (Combiner) ซึ่งแสดงชื่อถนนไม่ได้ |
| `hud-eu-region.sh` | ไม่ใส่ในแพ็กเกจ Mazda 2 |
| `android-auto.sh` | เพิ่มการตรวจว่ามีไฟล์ shim/config จาก Release ZIP ทางการครบ **ก่อน** แก้ `sm.conf` (ต้นฉบับจะแก้ `sm.conf` ก่อนแล้วค่อยคัดลอก shim) |
| `fuel-consumption.sh` | แก้ข้อความบนจอให้ระบุว่าแสดงค่าในหน่วยที่รถตั้งไว้ (km/L หรือ L/100km) — ตัว tweak ใช้ได้กับ km/L อยู่แล้ว |
| `*.md5` | สร้างใหม่ทั้งหมดให้ตรงกับสคริปต์ที่แก้ |

## ต้องมีก่อน

1. เฟิร์มแวร์ **74.00.324A** (อัปจาก 70.00.335 4A N ด้วยไฟล์โซน ADR ให้เสร็จก่อน)
2. Flash Drive **FAT32** ขนาดไม่เกิน 32 GB และว่างอย่างน้อย 200 MB (สำหรับ backup)

## เตรียม USB

**แบบที่ 1 — ไม่ใช้ Android Auto mod:** แตก `mzd-v74-tweaks-mazda2.zip` ลง Root ของ USB ได้เลย (ถ้าเผลอกด Android Auto Mods สคริปต์จะแจ้งว่าไฟล์ไม่ครบและไม่แก้อะไร)

**แบบที่ 2 — ต้องการ Android Auto mod ด้วย:**
1. ดาวน์โหลด Release ZIP ทางการจาก https://github.com/piotrmocko/mzd-v74-tweaks/releases แล้วแตกลง Root ของ USB
2. แตก `mzd-v74-tweaks-mazda2.zip` ทับลงไป (เลือก Replace/เขียนทับทั้งหมด)
3. ลบ `hud-eu-region.sh` และ `hud-eu-region.sh.md5` ออก (ไม่ลบก็ได้ launcher จะไม่เสนอให้รัน)

หลังเตรียมเสร็จ ที่ Root ของ USB ต้องมี `run.sh`, `launcher.sh`, `mazda2-check.sh`, ไฟล์ `.md5`
โฟลเดอร์ `jci-mods/ jci-org/ jci-shims/` และไฟล์ `jci-autoupdate` กับไฟล์ `.up` ชื่อยาวๆ (ห้ามเปลี่ยนชื่อ)

## ติดตั้งในรถ

1. ติดเครื่องยนต์ (เกียร์ P + เบรกมือ) รอจอบูตเสร็จ
2. เสียบ USB ที่ช่อง USB ของรถ รอหน้า **MZD Scripts Launcher - Mazda 2** ขึ้น
3. กด **Open** ที่ **Mazda 2 Compatibility Check** ก่อนเสมอ แล้วอ่านผล 2 หน้า:
   - `can install` = ติดตั้งได้
   - `already installed` = ลงไว้แล้ว
   - `NOT compatible (file differs)` = ไฟล์ในรถต่างจากต้นฉบับ **อย่าลงตัวนั้น** (สคริปต์ก็จะไม่ยอมลงอยู่แล้ว)
4. กลับมาที่ Launcher (กด Start over) แล้วรัน **Backup JCI** (20–30 นาที เหยียบเบรกทุก ~15 นาทีถ้าอยู่ในโหมด ACC)
5. รัน tweak ที่ผลตรวจบอกว่า `can install` ทีละตัว:
   - **Touchscreen** → Yes
   - **No More Disclaimer** → Install
   - **Fuel Consumption** → Bar values: Install, Fuel ending screen: Install, Fuel ending data: Install (Mazda 2 ไทยส่วนใหญ่มี i-stop ต้องลงครบ 3 ตัว)
   - **Android Auto Mods** → เฉพาะคันที่เปลี่ยน USB Hub เป็นรุ่นรองรับ CarPlay/Android Auto แล้ว
6. เลือก **Reboot now** แล้วถอด USB

## ถ้ามีปัญหา

- ดู log ที่โฟลเดอร์ `logs/` บน USB (`mazda2-check.log`, `fuel-consumption.log` ฯลฯ)
- ถ้าผลตรวจขึ้น `file differs` ให้เก็บโฟลเดอร์ `mazda2-originals/` และ `logs/mazda2-check.log` ไว้
  ใช้สำหรับดัดแปลง patch (`jci-patches/*.py`) ให้ตรงกับไฟล์ของโซน 4A N
- ถอนการติดตั้ง: รันสคริปต์เดิมแล้วเลือก Uninstall (Touchscreen เลือก No)

## สร้าง ZIP เอง

```sh
sh build/package-mazda2.sh      # ได้ dist/mzd-v74-tweaks-mazda2.zip
```

License: CC BY-NC-SA 4.0 ตามต้นฉบับ
