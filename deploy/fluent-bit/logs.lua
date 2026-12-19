-- Turns a Docker json-file record ({log, stream, time, file}) into {log, service, level, ...}.
-- The compose service comes from the container's config.v2.json (read once per container); lines
-- of containers outside the english-vocab project are dropped.

local services = {} -- container id -> service name, or false when not ours

local function service_of(id)
  local cached = services[id]
  if cached ~= nil then return cached end
  local service = false
  local f = io.open("/var/lib/docker/containers/" .. id .. "/config.v2.json", "r")
  if f then
    local config = f:read("*a")
    f:close()
    if config:find('"com.docker.compose.project":"english-vocab"', 1, true) then
      service = config:match('"com.docker.compose.service":"([^"]+)"') or false
    end
  end
  services[id] = service
  return service
end

local mysql_levels = { ERROR = "error", Warning = "warn", Note = "info", System = "info" }
local cloudflared_levels = { ERR = "error", WRN = "warn", INF = "info", DBG = "debug" }

function process(tag, timestamp, record)
  local id = record.file and record.file:match("containers/(%x+)/")
  local service = id and service_of(id)
  if not service then return -1, timestamp, record end

  local line = (record.log or ""):gsub("\n$", "")
  local out = { log = line, service = service }

  if service == "backend" then
    -- One pino JSON object per line; the fields are simple strings and numbers.
    out.level = line:match('"level":"(%a+)"')
    out.operation = line:match('"operation":"([^"]*)"')
    out.outcome = line:match('"outcome":"([^"]*)"')
    out.user_id = line:match('"userId":(%d+)')
    out.req_id = line:match('"req":{"id":"([^"]*)"')
    out.context = line:match('"context":"([^"]*)"')
  elseif service == "mysql" then
    out.level = mysql_levels[line:match("%[(%a+)%]") or ""]
  elseif service == "cloudflared" then
    out.level = cloudflared_levels[line:match("^%S+ (%u%u%u) ") or ""]
  elseif service == "fluent-bit" then
    -- "[2026/12/19 18:00:00.123] [ warn] [output:loki:loki.0] ..."
    out.level = line:match("^%[[^%]]*%] %[%s*(%a+)%]")
  end

  return 1, timestamp, out
end
