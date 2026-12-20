extends RefCounted
## reaction.respawn: checkpoints, death timers, kill plane, post-respawn invulnerability.
## Events (st.events, rebuilt every step/touch/died): {type: "checkpoint"|"died"|"fell"|"respawn", ...}.


static func create(opts: Dictionary = {}) -> Dictionary:
	return {
		"delay": float(opts.get("delay", 2.0)), "invuln": float(opts.get("invuln", 2.0)),
		"kill_y": float(opts.get("kill_y", -50.0)), "default_spawn": opts.get("default_spawn", Vector3.ZERO),
		"yaw": float(opts.get("yaw", 0.0)), "ordered": bool(opts.get("ordered", false)),
		"checkpoints": [], "active": {}, "dead": {}, "invuln_t": {}, "events": [],
	}


static func add_checkpoint(st: Dictionary, id: String, pos: Vector3, radius: float = 2.0, yaw: float = 0.0, order: int = -1, team: String = "") -> void:
	var cps: Array = st["checkpoints"]
	cps.append({"id": id, "pos": pos, "radius": radius, "yaw": yaw, "order": order if order >= 0 else cps.size(), "team": team})


static func _cp(st: Dictionary, id: String) -> Dictionary:
	for c: Dictionary in st["checkpoints"]:
		if c["id"] == id:
			return c
	return {}


## Activates the nearest checkpoint in range for this team ("" = no team). Returns its id or "".
static func touch(st: Dictionary, pos: Vector3, team: String = "") -> String:
	var active: Dictionary = st["active"]
	var cur: Dictionary = _cp(st, String(active.get(team, "")))
	var best: Dictionary = {}
	var bd: float = INF
	for c: Dictionary in st["checkpoints"]:
		var ct: String = c["team"]
		if ct != "" and ct != team:
			continue
		if c["id"] == active.get(team, ""):
			continue
		if bool(st["ordered"]) and not cur.is_empty() and int(c["order"]) <= int(cur["order"]):
			continue
		var d: float = pos.distance_to(c["pos"])
		if d <= float(c["radius"]) and d < bd:
			bd = d
			best = c
	if best.is_empty():
		return ""
	active[team] = best["id"]
	(st["events"] as Array).append({"type": "checkpoint", "id": best["id"], "team": team})
	return String(best["id"])


static func died(st: Dictionary, who: String, team: String = "") -> bool:
	var dead: Dictionary = st["dead"]
	if dead.has(who):
		return false
	dead[who] = {"t": float(st["delay"]), "team": team}
	(st["invuln_t"] as Dictionary).erase(who)
	(st["events"] as Array).append({"type": "died", "who": who})
	return true


static func is_dead(st: Dictionary, who: String) -> bool:
	return (st["dead"] as Dictionary).has(who)


static func invulnerable(st: Dictionary, who: String) -> bool:
	return float((st["invuln_t"] as Dictionary).get(who, 0.0)) > 0.0


static func spawn_for(st: Dictionary, team: String = "") -> Dictionary:
	var c: Dictionary = _cp(st, String((st["active"] as Dictionary).get(team, "")))
	if c.is_empty():
		return {"pos": st["default_spawn"], "yaw": st["yaw"]}
	return {"pos": c["pos"], "yaw": c["yaw"]}


static func step(st: Dictionary, dt: float, actors: Dictionary = {}) -> Array:
	var events: Array = []
	st["events"] = events
	var out: Array = []
	var inv: Dictionary = st["invuln_t"]
	for who: String in inv.keys():
		var left: float = float(inv[who]) - dt
		if left <= 0.0:
			inv.erase(who)
		else:
			inv[who] = left
	var dead: Dictionary = st["dead"]
	var names: Array = actors.keys()
	names.sort()
	for who: String in names:
		if not dead.has(who) and (actors[who] as Vector3).y < float(st["kill_y"]):
			events.append({"type": "fell", "who": who})
			died(st, who)
	var ids: Array = dead.keys()
	ids.sort()
	for who: String in ids:
		var d: Dictionary = dead[who]
		d["t"] = float(d["t"]) - dt
		if float(d["t"]) > 0.0:
			continue
		var sp: Dictionary = spawn_for(st, String(d["team"]))
		dead.erase(who)
		if float(st["invuln"]) > 0.0:
			inv[who] = float(st["invuln"])
		var ev: Dictionary = {"type": "respawn", "who": who, "pos": sp["pos"], "yaw": sp["yaw"]}
		out.append(ev)
		events.append(ev)
	return out
