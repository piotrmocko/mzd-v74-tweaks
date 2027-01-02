-- Runtime settings manager for libpatch.conf and Resolution DPI
local lfs = require('lfs')

-- Saved package layout from lib/packages.sh (persistent package format 1).
local PACKAGE = '/tmp/mnt/data_persist/mzd-tweaks/installed/android-auto/package'
local DPI = 'resolution_dpi'

local DEFAULTS = {
    touch = true,
    hud = true,
    hud_transport = 'svcnavi',
    force_street_name = true,
    hud_fold_latin = true,
    use_protocol_v1_6 = false,
    roundabout_prepend_exit_number = true,
    compass_always_on = true,
    aa_speed_limit = false,
    aa_speed_limit_flavors = '',
    bt_pairing_bypass_all_devices = false,
    bt_pairing_show_device_notification = false,
    mute_pauses_phone = true,
    unmute_starts_playback = false,
    block_headunit_media_play = false,
    aa_audio_low_latency = false,
    hud_maneuver_max_distance_m = 0,
    aa_hub_override = true,
    wireless = false,
    aa_iface = 'wlan0',
    aa_channel = 6
}

local CHANNELS_5GHZ = {
    [36] = true, [40] = true, [44] = true, [48] = true,
    [149] = true, [153] = true, [157] = true, [161] = true, [165] = true
}

local function is_valid_channel(iface, channel)
    if type(channel) ~= 'number' or channel % 1 ~= 0 then return false end
    if iface == 'wlan0' then return channel >= 1 and channel <= 13 end
    if iface == 'wlan1' then return CHANNELS_5GHZ[channel] == true end
    return false
end

local function default_channel(iface)
    return iface == 'wlan0' and 6 or 36
end

local function parse_bool(str, default)
    if not str then return default end
    local s = str:lower():match('^%s*(.-)%s*$')
    if s == 'true' or s == '1' or s == 'yes' or s == 'on' then return true end
    if s == 'false' or s == '0' or s == 'no' or s == 'off' then return false end
    return default
end

local function parse_number(str, default)
    if not str then return default end
    local digits = str:match('(%d+)')
    if digits then
        return tonumber(digits) or default
    end
    return default
end

local function parse_choice(str, default, allowed)
    if not str then return default end
    local s = str:lower():match('^%s*(.-)%s*$')
    if allowed[s] then return s end
    return default
end

return function(context)
    local fs = context.files
    local path = assert(context.config and context.config.libpatch, 'libpatch config path is not configured')

    -- Read-only: the saved settings.conf and the bounds from the saved manifest.
    local function package_dpi()
        local manifest = fs.read(PACKAGE .. '/tweaks/android-auto/manifest.conf', 65536)
        local limits = {}
        for line in manifest:gmatch('[^\r\n]+') do
            local field, val = line:match('^setting%.resolution_dpi%.([a-z]+)=(%d+)$')
            if field and (field == 'min' or field == 'max' or field == 'step') then
                limits[field] = tonumber(val)
                if limits.min and limits.max and limits.step then break end
            end
        end
        for _, field in ipairs({ 'min', 'max', 'step' }) do
            assert(limits[field], 'The saved manifest has no Resolution DPI ' .. field .. '.')
        end
        local saved = fs.read(PACKAGE .. '/settings.conf', 65536)
        local value = nil
        for line in saved:gmatch('[^\r\n]+') do
            local val = line:match('^resolution_dpi=(%d+)$')
            if val then value = tonumber(val); break end
        end
        assert(value, 'The saved settings have no Resolution DPI.')
        return value, limits
    end

    -- Last ERROR line of the apply script, or its last line, for the caller.
    local function failure_reason(output)
        local reason = ''
        for line in output:gmatch('[^\r\n]+') do
            local message = line:match('^ERROR: (.+)$')
            if message then reason = message elseif reason == '' then reason = line end
        end
        if reason == '' then reason = 'The setting could not be applied.' end
        return reason:sub(1, 400)
    end

    -- Runs the saved apply script; it owns locks, rollback and the saved inventory.
    -- Callers pass only validated values: no caller text reaches the shell.
    local function run_apply(arguments)
        local log = '/tmp/mzd-aa-settings.' .. fs.random() .. '.log'
        local status = os.execute(string.format("/bin/sh '%s/tweaks/android-auto/apply-settings.sh' %s >'%s' 2>&1",
            PACKAGE, arguments, log))
        local output = ''
        local handle = io.open(log, 'rb')
        if handle then output = handle:read(8192) or ''; handle:close() end
        os.remove(log)
        -- Lua 5.1 returns the wait status; later versions return true on success.
        if status ~= 0 and status ~= true then error(failure_reason(output), 0) end
    end

    -- Returns true when the value changed and a CMU restart is needed.
    local function apply_dpi(value)
        local current, limits = package_dpi()
        assert(type(value) == 'number' and value % 1 == 0 and value >= limits.min and value <= limits.max
            and (value - limits.min) % limits.step == 0, 'Invalid Resolution DPI value.')
        if value == current then return false end
        run_apply(string.format('resolution_dpi=%d', value))
        return true
    end

    local function flavor_priority(conf_path)
        local ok_read, content = pcall(fs.read, conf_path, 16384)
        if not ok_read or type(content) ~= 'string' then
            return 100
        end
        local prio = 100
        for line in content:gmatch('[^\r\n]+') do
            local clean = line:gsub('#.*$', ''):match('^%s*(.-)%s*$')
            if clean:sub(1, 1) == '[' then
                break
            end
            local val = clean:match('^priority%s*=%s*([+-]?%d+)')
            if val then
                prio = tonumber(val) or prio
            end
        end
        return prio
    end

    local function list_flavors()
        local dir = path:match('^(.*)/')
        local flavors_dir = dir and (dir .. '/speed_limit') or nil
        local flavors = {}
        if not flavors_dir then
            return flavors
        end
        local ok_list, entries
        if type(fs.list) == 'function' then
            ok_list, entries = pcall(fs.list, flavors_dir)
        elseif type(lfs.attributes) == 'function' and type(lfs.dir) == 'function' then
            if lfs.attributes(flavors_dir, 'mode') == 'directory' then
                ok_list, entries = true, {}
                for name in lfs.dir(flavors_dir) do
                    if name ~= '.' and name ~= '..' then
                        entries[#entries + 1] = name
                    end
                end
            end
        end
        if not ok_list or type(entries) ~= 'table' then
            return flavors
        end
        local items = {}
        for _, name in ipairs(entries) do
            if type(name) == 'string' and name:match('^[A-Za-z0-9_-]+$') then
                local sub = flavors_dir .. '/' .. name
                local conf_path = sub .. '/flavor.conf'
                local is_valid = false
                if type(fs.directory) == 'function' and type(fs.regular) == 'function' then
                    is_valid = pcall(fs.directory, sub) and pcall(fs.regular, conf_path)
                elseif type(lfs.attributes) == 'function' then
                    is_valid = lfs.attributes(sub, 'mode') == 'directory'
                        and lfs.attributes(conf_path, 'mode') == 'file'
                end
                if is_valid then
                    items[#items + 1] = { name = name, prio = flavor_priority(conf_path) }
                end
            end
        end
        table.sort(items, function(a, b)
            if a.prio ~= b.prio then return a.prio < b.prio end
            return a.name < b.name
        end)
        for i = 1, #items do
            flavors[i] = items[i].name
        end
        return flavors
    end

    local function read_settings()
        local settings = {}
        for k, v in pairs(DEFAULTS) do
            settings[k] = v
        end
        if not fs.exists(path) then
            return settings
        end
        local content = fs.read(path, 65536)
        if not content then
            return settings
        end
        for line in content:gmatch('[^\r\n]+') do
            local clean = line:match('^%s*([^#]+)')
            if clean then
                local k, v = clean:match('^([A-Za-z0-9_]+)%s*=%s*(.*)$')
                if k and v then
                    k = k:lower():match('^%s*(.-)%s*$')
                    v = v:match('^%s*(.-)%s*$')
                    if k == 'hud_transport' then
                        settings.hud_transport = parse_choice(v, DEFAULTS.hud_transport, { svcnavi = true, vbs = true })
                    elseif k == 'hud_maneuver_max_distance_m' then
                        settings.hud_maneuver_max_distance_m = parse_number(v, DEFAULTS.hud_maneuver_max_distance_m)
                    elseif k == 'aa_iface' then
                        settings.aa_iface = parse_choice(v, DEFAULTS.aa_iface, { wlan0 = true, wlan1 = true })
                    elseif k == 'aa_channel' then
                        local ch = parse_number(v, nil)
                        if ch then settings.aa_channel = ch end
                    elseif k == 'aa_speed_limit_flavors' then
                        settings.aa_speed_limit_flavors = v
                    elseif DEFAULTS[k] ~= nil then
                        settings[k] = parse_bool(v, DEFAULTS[k])
                    end
                end
            end
        end
        if not is_valid_channel(settings.aa_iface, settings.aa_channel) then
            settings.aa_channel = default_channel(settings.aa_iface)
        end
        return settings
    end

    local function format_config_line(k, val)
        if type(val) == 'boolean' then
            val = val and 'true' or 'false'
        else
            val = tostring(val)
        end
        if val == '' then
            return k .. ' ='
        end
        return k .. ' = ' .. val
    end

    local function write_settings(updates)
        local content = ''
        if fs.exists(path) then
            content = fs.read(path, 65536) or ''
        end

        local updated_keys = {}
        local lines = {}
        if #content > 0 and content:sub(-1) ~= '\n' then
            content = content .. '\n'
        end
        for line in content:gmatch('([^\r\n]*)\r?\n') do
            local clean = line:match('^%s*([^#]+)')
            local matched_key = nil
            if clean then
                local k = clean:match('^([A-Za-z0-9_]+)%s*=')
                if k then
                    k = k:lower():match('^%s*(.-)%s*$')
                    if updates[k] ~= nil then
                        matched_key = k
                        updated_keys[k] = true
                        table.insert(lines, format_config_line(k, updates[k]))
                    end
                end
            end
            if not matched_key then
                table.insert(lines, line)
            end
        end

        while #lines > 0 and lines[#lines] == '' do
            table.remove(lines)
        end

        -- Append any keys that weren't already present in the file
        for k, val in pairs(updates) do
            if not updated_keys[k] then
                table.insert(lines, format_config_line(k, val))
            end
        end

        local new_content = #lines > 0 and (table.concat(lines, '\n') .. '\n') or ''
        local dir = path:match('^(.*)/')
        if dir and not fs.exists(dir) then
            lfs.mkdir(dir)
        end

        local staging_dir = (context.data and fs.exists(context.data) and context.data)
            or (fs.exists('/tmp/mnt/data_persist/mzd-tweaks/gui-data/android-auto') and '/tmp/mnt/data_persist/mzd-tweaks/gui-data/android-auto')
        fs.write_atomic(path, new_content, staging_dir)
    end

    local function get_limits_and_unavailable()
        local limits = { aa_speed_limit_flavors = list_flavors() }
        local unavailable = {}
        local ok, val, lim = pcall(package_dpi)
        if ok then
            limits[DPI] = lim
            return limits, unavailable, val
        end
        unavailable[DPI] = tostring(val):sub(1, 400)
        return limits, unavailable, nil
    end

    local function get_full_settings()
        local settings = read_settings()
        local limits, unavailable, dpi_val = get_limits_and_unavailable()
        if dpi_val ~= nil then
            settings[DPI] = dpi_val
        end
        return settings, limits, unavailable
    end

    -- The Android Auto libraries read libpatch.conf only when MZD boots, so
    -- changes saved here need a reboot. The service reads nothing at startup
    -- and tracks only changes made through it: before a key is first written,
    -- its current value becomes that key's baseline. A reboot is required while
    -- any written key differs from its baseline. Whoever edits the file in
    -- another way (for example over SSH) is responsible for that reboot. A
    -- service restart forgets the baselines.
    local applied = {}
    local current_values = {}

    local function is_reboot_required()
        for k, v in pairs(applied) do
            if current_values[k] ~= v then return true end
        end
        return false
    end

    local function remember(updates)
        local current
        for k in pairs(updates) do
            if applied[k] == nil then
                if k == DPI then
                    local ok, val = pcall(package_dpi)
                    if ok then
                        applied[k] = val
                        if current_values[k] == nil then current_values[k] = val end
                    end
                else
                    current = current or read_settings()
                    applied[k] = current[k]
                    if current_values[k] == nil then current_values[k] = current[k] end
                end
            end
        end
    end

    local function result(settings, limits, unavailable)
        local reboot_required = is_reboot_required()
        return {
            success = true,
            settings = settings,
            limits = limits or {},
            unavailable = unavailable or {},
            restart_required = reboot_required,
            rebootRequired = reboot_required
        }
    end

    local function valid_update(k, v)
        if k == 'hud_transport' then return v == 'svcnavi' or v == 'vbs' end
        if k == 'hud_maneuver_max_distance_m' then return type(v) == 'number' and v >= 0 end
        if k == 'aa_iface' then return v == 'wlan0' or v == 'wlan1' end
        if k == 'aa_channel' then
            return type(v) == 'number' and v % 1 == 0 and (is_valid_channel('wlan0', v) or is_valid_channel('wlan1', v))
        end
        if k == 'aa_speed_limit_flavors' then
            if type(v) ~= 'string' then return false end
            if v == '' then return true end
            local avail = {}
            for _, name in ipairs(list_flavors()) do
                avail[name] = true
            end
            local seen = {}
            local pos = 1
            while true do
                local comma = v:find(',', pos, true)
                local tok = comma and v:sub(pos, comma - 1) or v:sub(pos)
                if tok == '' or not avail[tok] or seen[tok] then return false end
                seen[tok] = true
                if not comma then break end
                pos = comma + 1
            end
            return true
        end
        return DEFAULTS[k] ~= nil and type(v) == 'boolean'
    end

    -- Saves wireless, aa_iface and aa_channel through the saved apply script: it
    -- writes them to libpatch.conf and adds or removes the Bluetooth wireless
    -- Android Auto record to match, both or neither. With wireless off the CMU
    -- no longer offers wireless Android Auto, so an external dongle can connect.
    -- The shims and Bluetooth read them when the CMU boots.
    local function apply_wireless(wireless, iface, channel)
        assert(type(wireless) == 'boolean', 'Invalid wireless value')
        assert(iface == 'wlan0' or iface == 'wlan1', 'Invalid aa_iface value')
        assert(is_valid_channel(iface, channel), 'Invalid aa_channel for ' .. tostring(iface))
        run_apply(string.format('wireless=%s aa_iface=%s aa_channel=%d',
            wireless and 'true' or 'false', iface, channel))
    end

    -- Effective wireless keys: a given value, else the saved one.
    -- Not `a and b or c`: that turns wireless = false back into the saved true.
    local function save_wireless(settings)
        local cur = read_settings()
        local function pick(value, saved)
            if value == nil then return saved end
            return value
        end
        local eff_wireless = pick(settings.wireless, cur.wireless)
        local eff_iface = pick(settings.aa_iface, cur.aa_iface)
        local eff_channel = pick(settings.aa_channel, cur.aa_channel)
        remember({ wireless = eff_wireless, aa_iface = eff_iface, aa_channel = eff_channel })
        apply_wireless(eff_wireless, eff_iface, eff_channel)
    end

    -- MZD stores the answer to its "Enable Android Auto" pop-up for the last ten USB
    -- devices. This is the call MZD's own Android Auto service saves them with: it
    -- also updates the services that keep the list in memory. Writing the settings
    -- nodes directly does not, and the old list would be saved again later.
    local AA_RECORD_EMPTY = ',0000,0000,0000,0000,' -- serial, its length, answer, last video, last audio
    local AA_DEVICES_EMPTY = AA_RECORD_EMPTY:rep(10)
    local AA_DEVICES_KEY = { 'string:com/jci/blm/settings', 'string:AndroidAuto', 'string:SerialID_AA' }
    local AA_DEVICES_ACTION = 'uint32:12517889' -- setting ID 0xBF in the upper half, flags 0x0201
    local SETTINGS_OK = 100

    local function run_mzd(program, arguments, timeout)
        local process = package.loaded.process
        assert(type(process) == 'table' and type(process.run) == 'function', 'Shared process runner is unavailable.')
        local command = { 'LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib', program }
        for _, arg in ipairs(arguments) do command[#command + 1] = arg end
        local result = process.run('/usr/bin/env', command, nil, nil, timeout)
        if type(result) ~= 'table' or not result.started or result.exitCode ~= 0 or result.signal then return nil end
        return tostring(result.stdout or '')
    end

    -- Returns the device list from the reply. It holds serial numbers: never log it.
    local function aa_devices_call(method, value)
        local arguments = { '--print-reply', '--reply-timeout=2000', '--address=unix:path=/tmp/dbus_service_socket',
            '--type=method_call', '--dest=com.jci.settings', '/com/jci/settings',
            'com.jci.settings.' .. method .. '_Settings_BLM_Settings_pChar' }
        for _, arg in ipairs(AA_DEVICES_KEY) do arguments[#arguments + 1] = arg end
        if value then arguments[#arguments + 1] = 'string:' .. value end
        arguments[#arguments + 1] = 'uint32:0'
        arguments[#arguments + 1] = AA_DEVICES_ACTION
        local reply = run_mzd('/usr/bin/dbus-send', arguments, 3)
        if not reply then error('MZD settings did not answer (' .. method .. ').', 0) end
        local devices, status = reply:match('string "([^"]*)"%s+uint32 %d+%s+uint32 (%d+)%s*$')
        if tonumber(status or '') ~= SETTINGS_OK then
            error('MZD settings refused the request (' .. method .. ', ' .. tostring(status) .. ').', 0)
        end
        return devices
    end

    -- saved is false when the list is cleared only in memory: MZD then saves it at
    -- the next normal ignition off, but a forced reboot would bring the devices back.
    local function forget_devices()
        aa_devices_call('Set', AA_DEVICES_EMPTY)
        if aa_devices_call('Get') ~= AA_DEVICES_EMPTY then
            error('MZD still has stored Android Auto devices.', 0)
        end
        local ok, output = pcall(run_mzd, '/jci/settings/settings', { '--uri=tcpip://', '--method=flush' }, 5)
        return { success = true, saved = ok and output ~= nil and not output:find('Failed to', 1, true) }
    end

    return {
        request = function(operation, args)
            args = args or {}
            if operation == 'get' then
                local settings, limits, unavailable = get_full_settings()
                for k, v in pairs(settings) do
                    current_values[k] = v
                end
                return result(settings, limits, unavailable)
            elseif operation == 'set' then
                local key = args.key
                local value = args.value
                assert(type(key) == 'string' and (key == DPI or DEFAULTS[key] ~= nil), 'Invalid setting key')
                if key == DPI then
                    remember({ [key] = value })
                    apply_dpi(value)
                    current_values[DPI] = value
                    local limits, unavailable = get_limits_and_unavailable()
                    return result({ [DPI] = value }, limits, unavailable)
                end
                assert(valid_update(key, value), 'Invalid value for ' .. key)
                if key == 'aa_channel' then
                    local cur = read_settings()
                    assert(is_valid_channel(cur.aa_iface, value), 'Invalid aa_channel for ' .. cur.aa_iface)
                elseif key == 'aa_iface' then
                    local cur = read_settings()
                    assert(is_valid_channel(value, cur.aa_channel), 'Current aa_channel is invalid for ' .. value)
                end
                if key == 'wireless' or key == 'aa_iface' or key == 'aa_channel' then
                    save_wireless({ [key] = value })
                else
                    remember({ [key] = value })
                    write_settings({ [key] = value })
                end
                local settings = read_settings()
                local limits, unavailable = get_limits_and_unavailable()
                for k, v in pairs(settings) do
                    current_values[k] = v
                end
                return result(settings, limits, unavailable)
            elseif operation == 'forget-devices' then
                return forget_devices()
            elseif operation == 'reboot' then
                -- Only the GUI asks for this, after the driver confirms it and
                -- every queued save has finished. On success MZD restarts, so
                -- usually no response arrives.
                assert(next(applied) ~= nil and is_reboot_required(), 'No saved changes to apply')
                local dir = path:match('^(.*)/')
                if dir and fs.exists(dir) then
                    fs.sync_directory(dir)
                end
                local status = os.execute('reboot')
                assert(status == 0 or status == true, 'Failed to reboot MZD (status ' .. tostring(status) .. ')')
                return { success = true }
            elseif operation == 'save' then
                local settings = args.settings
                assert(type(settings) == 'table', 'Settings table expected')
                if settings[DPI] ~= nil then
                    remember({ [DPI] = settings[DPI] })
                    apply_dpi(settings[DPI])
                    current_values[DPI] = settings[DPI]
                end
                if settings.wireless ~= nil or settings.aa_iface ~= nil or settings.aa_channel ~= nil then
                    save_wireless(settings)
                end
                local valid_updates = {}
                for k, v in pairs(settings) do
                    if k ~= DPI and k ~= 'wireless' and k ~= 'aa_iface' and k ~= 'aa_channel' and valid_update(k, v) then
                        valid_updates[k] = v
                    end
                end
                if next(valid_updates) ~= nil then
                    remember(valid_updates)
                    write_settings(valid_updates)
                end
                local full_settings, limits, unavailable = get_full_settings()
                for k, v in pairs(full_settings) do
                    current_values[k] = v
                end
                return result(full_settings, limits, unavailable)
            else
                error('Unknown operation: ' .. tostring(operation))
            end
        end
    }
end
