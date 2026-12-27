# Sourced by the agent helpers. Every worktree of one clone shares one state folder in the main checkout,
# so agents in different worktrees see the same slots and heartbeats. OC_AGENTS_DIR overrides it.

if [ -z "${OC_AGENTS_DIR:-}" ]; then
  # Source without git is one checkout with a state folder of its own.
  common=$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) ||
    common=$(cd "$(dirname "$0")/../.." && pwd)/.git
  OC_AGENTS_DIR=$(dirname "$common")/.local/agents
fi

is_alive() {
  [ -n "$1" ] && kill -0 "$1" 2>/dev/null
}

# Prints the process id of every live owner of the given lock folders. A process that started after the lock was
# written is not its owner: it got the process id of the owner, which has ended.
live_owners() {
  local lock pid ran written
  for lock in "$@"; do
    pid=
    { read -r pid <"$lock/pid"; } 2>/dev/null
    is_alive "$pid" || continue
    ran=$(ps -o etime= -p "$pid" 2>/dev/null |
      awk -F '[-:]' '{ s = $NF + 60 * $(NF - 1); if (NF > 2) s += 3600 * $(NF - 2); if (NF > 3) s += 86400 * $(NF - 3); print s }')
    written=$(modified_at "$lock/pid" 2>/dev/null)
    [ -z "$ran" ] || [ -z "$written" ] || [ $(($(date +%s) - ran)) -le $((written + 3)) ] || continue
    echo "$pid"
  done
}

# setting <key> <value of its environment variable> <default>: the last line `<key>=<whole number>` of the file `limits`
# in the state folder wins, so one edit changes the running commands of all worktrees (docs/agents.md).
setting() {
  local line value=
  while read -r line || [ -n "$line" ]; do
    [[ $line =~ ^$1=(0|[1-9][0-9]*)$ ]] && value=${BASH_REMATCH[1]}
  done 2>/dev/null <"$OC_AGENTS_DIR/limits"
  echo "${value:-${2:-$3}}"
}

# The load of the last minute.
load_average() {
  LC_ALL=C uptime | sed 's/.*load average[s]*: *//; s/[, ].*//'
}

# find_browser_limit <heavy jobs>: sets browser_limit and limit_from, by the rules of tools/lab/browser-limit.ts. Needs
# count_browsers first.
find_browser_limit() {
  local cores load by_load=10
  limit_from=file
  browser_limit=$(setting browsers '' '')
  if [ -z "$browser_limit" ] && [ -n "${OC_LAB_BROWSERS:-}" ]; then
    limit_from=env
    browser_limit=$OC_LAB_BROWSERS
  elif [ -z "$browser_limit" ]; then
    limit_from=heavy
    browser_limit=10
    [ "$1" -ge 2 ] && browser_limit=8
    [ "$1" -ge 4 ] && browser_limit=6
    cores=$(getconf _NPROCESSORS_ONLN)
    load=$(load_average)
    load=${load%.*}
    [ "$load" -ge $((2 * cores)) ] && by_load=8
    [ "$load" -ge $((4 * cores)) ] && by_load=5
    [ "$by_load" -lt "$browser_limit" ] && limit_from=load browser_limit=$by_load
    [ "$browser_limit" -gt "$cores" ] && browser_limit=$cores
  fi
  [ "$browser_limit" -lt 1 ] && browser_limit=1
  if [ "$old_requests" -gt 0 ] && [ "$browser_limit" -gt 6 ]; then
    limit_from=old
    browser_limit=6
  fi
}

# Reads the files of the lab's browser pool (tools/lab/browser-pool.ts), <number>-<pid>-<slots>-<id>, and sets
# browsers_running and browsers_measured (slots in use by other commands and by commands under measure) and
# browsers_waiting (slots asked for, by commands in the queue and commands that a measurement holds back). Also
# requests_waiting, priority_waiting (those with OC_LAB_PRIORITY=1), largest_waiting, old_requests (of worktrees without the live limit), and the files of both kinds, whose modified time is the start or the request.
count_browsers() {
  local ticket rest pid slots state
  browsers_running=0 browsers_measured=0 browsers_waiting=0 requests_waiting=0 priority_waiting=0 largest_waiting=0 old_requests=0
  running_files=() waiting_files=()
  for ticket in "$OC_AGENTS_DIR"/locks/browsers/tickets/* "$OC_AGENTS_DIR"/locks/browsers/held/*; do
    [ -f "$ticket" ] || continue
    rest=${ticket##*/}
    rest=${rest#*-}
    pid=${rest%%-*}
    rest=${rest#*-}
    slots=${rest%%-*}
    is_alive "$pid" || continue
    [[ $ticket == *-[np][0-9]*-3 ]] || old_requests=$((old_requests + 1))
    state=
    { read -r state <"$ticket"; } 2>/dev/null
    case "$state" in
    running)
      browsers_running=$((browsers_running + slots))
      running_files+=("$ticket")
      ;;
    measured)
      browsers_measured=$((browsers_measured + slots))
      running_files+=("$ticket")
      ;;
    *)
      browsers_waiting=$((browsers_waiting + slots))
      requests_waiting=$((requests_waiting + 1))
      [[ $ticket == *-p[0-9]*-3 ]] && priority_waiting=$((priority_waiting + 1))
      [ "$slots" -gt "$largest_waiting" ] && largest_waiting=$slots
      waiting_files+=("$ticket")
      ;;
    esac
  done
}

# Seconds since the oldest of the given files was modified; 0 without a file.
oldest_age() {
  local file at now oldest=0
  now=$(date +%s)
  for file in "$@"; do
    at=$(modified_at "$file" 2>/dev/null) || continue
    [ $((now - at)) -gt "$oldest" ] && oldest=$((now - at))
  done
  echo "$oldest"
}

modified_at() {
  date -r "$1" +%s
}

free_memory_percent() {
  if command -v memory_pressure >/dev/null 2>&1; then
    memory_pressure | awk '/free percentage/ {gsub("%", "", $NF); print $NF}'
  elif [ -r /proc/meminfo ]; then
    awk '/^MemTotal:/ {total = $2} /^MemAvailable:/ {free = $2} END {if (total) print int(free * 100 / total)}' /proc/meminfo
  fi
}

# macOS moves the process to the efficiency cores and back. Elsewhere it gets nice 19, which a user cannot undo,
# so it keeps the low priority until it ends.
hold_on_slow_cores() {
  if command -v taskpolicy >/dev/null 2>&1; then
    taskpolicy -b -p "$1" 2>/dev/null
  else
    renice -n 19 -p "$1" >/dev/null 2>&1
  fi
}

release_from_slow_cores() {
  if command -v taskpolicy >/dev/null 2>&1; then
    taskpolicy -B -p "$1" 2>/dev/null
  fi
}

# A child takes over the slow cores from its parent, and one that started after the last look of the measurement is in
# no list. The parent comes first, so a child that it starts meanwhile is already free.
release_tree() {
  local child
  release_from_slow_cores "$1"
  for child in $(pgrep -P "$1"); do release_tree "$child"; done
}

# release_held <file>: each line is the process id and the start time of a held process. Another start time is another
# process, which got the id of one that has ended.
release_held() {
  local pid since
  while read -r pid since; do
    [ -n "$since" ] && [ "$(started_at "$pid")" = "$since" ] && release_tree "$pid"
  done 2>/dev/null <"$1"
}

descendants() {
  local pid
  for pid in "$@"; do
    echo "$pid"
    descendants $(pgrep -P "$pid")
  done
}

# The share of all cores that was idle during the last second, in percent.
idle_cpu_percent() {
  local first second
  if [ -r /proc/stat ]; then
    first=$(awk '/^cpu / {t = 0; for (i = 2; i <= 9; i++) t += $i; print $5 + $6, t}' /proc/stat)
    sleep 1
    second=$(awk '/^cpu / {t = 0; for (i = 2; i <= 9; i++) t += $i; print $5 + $6, t}' /proc/stat)
    echo "$first $second" | awk '{print int(($3 - $1) * 100 / ($4 - $2 + ($4 == $2)))}'
  else
    LC_ALL=C iostat -n 0 -w 1 -c 2 | awk 'END {print $3}'
  fi
}

# When the process started, as text that stays the same: together with the id it names one process for good.
started_at() {
  LC_ALL=C ps -o lstart= -p "$1" 2>/dev/null | sed 's/  */ /g; s/ $//'
}

# Asks a process, everything under it and its process group, if it leads one, to end, and forces what is still there after 5 seconds.
end_tree() {
  local all pid tries
  all=$(printf '%s\n' $(descendants "$1") $(pgrep -g "$1") | sort -u)
  kill -TERM $all 2>/dev/null
  for ((tries = 0; tries < 50; tries++)); do
    for pid in $all; do kill -0 "$pid" 2>/dev/null && break; done
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.1
  done
  kill -KILL $all 2>/dev/null
  return 0
}

# run_with_me <file> <command...>: runs the command and returns its exit code. When this script is told to end, the
# command and everything it started end first. The file names the command's process, so that after a kill -9 of this
# script end_left_child can end what stayed behind. The function named in guard_command, if any, runs beside it.
run_with_me() {
  local file=$1 rc
  shift
  "$@" <&0 &
  child=$!
  trap 'end_tree "$child"; exit 130' INT
  trap 'end_tree "$child"; exit 143' TERM
  trap 'end_tree "$child"; exit 129' HUP
  echo "$child $(started_at "$child")" >"$file"
  if [ -n "${guard_command:-}" ]; then
    "$guard_command" >/dev/null 2>&1 &
    guard=$!
  fi
  wait "$child"
  rc=$?
  trap - INT TERM HUP
  rm -f "$file"
  return $rc
}

# Whether the process that such a file names still runs. Sets left_child.
has_left_child() {
  local start
  left_child=
  { read -r left_child start <"$1"; } 2>/dev/null
  [ -n "$left_child" ] && [ -n "$start" ] && [ "$(started_at "$left_child")" = "$start" ]
}

end_left_child() {
  if has_left_child "$1"; then end_tree "$left_child"; fi
}

# Frees the heavy slots whose owner is gone and ends the commands that such an owner left running.
clear_dead_heavy_slots() {
  local slot pid
  for slot in "$OC_AGENTS_DIR"/locks/heavy/slot*; do
    [ -d "$slot" ] || continue
    pid=
    { read -r pid <"$slot/pid"; } 2>/dev/null
    is_alive "$pid" && continue
    # Between its mkdir and its first write a slot has no owner yet.
    [ -n "$pid" ] || [ $(($(date +%s) - $(modified_at "$slot" 2>/dev/null || date +%s))) -gt 12 ] || continue
    end_left_child "$slot/child"
    rm -f "$slot/pid" "$slot/child"
    rmdir "$slot" 2>/dev/null
  done
}

# The most heavy jobs at once: two for every three cores, at most 8.
heavy_slots() {
  local slots
  slots=$(($(getconf _NPROCESSORS_ONLN) * 2 / 3))
  [ "$slots" -gt 8 ] && slots=8
  [ "$slots" -lt 2 ] && slots=2
  setting heavy_slots "${OC_HEAVY_SLOTS:-}" "$slots"
}
