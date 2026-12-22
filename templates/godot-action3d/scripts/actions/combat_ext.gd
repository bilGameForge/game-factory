extends RefCounted
## Combat extras layered on top of combat3d from outside (combat3d.gd itself is untouched, it stays bit-parity with JS):
## heavy (charged) attacks, grab + throw, stun meter / dizzy, knockdown / getup, heal, buffs (regen/might/ward/haste).
## Usage per frame:  var ev: Array = C3.step(world, inputs);  CombatExt.after_step(world, ext, ev)
## Extra fighter states (combat3d ignores unknown states: no moves start, no stun countdown): "dizzy", "down", "getup",
## "grabbing", "grabbed". This module counts them down and returns the fighter to "idle".
## Invulnerability while down/getup: the fighter's hurtboxes are swapped for a tiny sphere far below the map (restored after),
## so no hit/block/evade event is ever produced and no hp has to be undone. Projectiles use the same hurtboxes, so they miss too.
## Events emitted (via C3._emit): dizzy, recover, knockdown, getup, grab, throw, escape, grab-break, heal.
const C3 := preload("res://scripts/combat/combat3d.gd")
const J := preload("res://scripts/combat/js_compat.gd")

const PARK_HURT: Array = [{"id": "parked", "shape": {"type": "sphere", "r": 0.01}, "offset": [0.0, -1000.0, 0.0], "mult": 1}]


static func default_config() -> Dictionary:
	return {
		"stunPerDamage": 2.0, "stunMax": 100.0, "stunDelay": 90, "stunDecay": 0.5, "dizzyFrames": 90,
		"downFrames": 60, "getupFrames": 30,
		"holdFrames": 30, "pinDistance": 1.0, "throwDamage": 12.0, "throwKb": 8.0, "throwDownFrames": 45, "escapeMash": 6,
		"regenEvery": 30, "regenHeal": 2.0, "mightMult": 1.5, "wardMult": 0.5, "hasteMult": 1.4,
	}


static func create_ext(opts: Dictionary = {}) -> Dictionary:
	var cfg: Dictionary = default_config()
	for k in opts.keys():
		cfg[k] = opts[k]
	return {"cfg": cfg, "data": {}, "grabs": []}


static func _num(ext: Dictionary, key: String) -> float:
	return float(ext["cfg"][key])


## Per-fighter ext data (created on demand).
static func data_of(ext: Dictionary, fid) -> Dictionary:
	var d: Dictionary = ext["data"]
	if not d.has(fid):
		d[fid] = {"stun": 0.0, "stunIdle": 0, "dizzy": 0, "charge": -1, "heavy": null, "kd": null, "saved": null, "mash": 0}
	return d[fid]


static func _alive(f) -> bool:
	return f != null and f["state"] != "dead"


# ---------------- statuses / heal / buffs ----------------
## Adds the positive status defs to the world: regen (heal over time), might (damageMult), ward (defenseMult), haste (speedMult).
static func install_statuses(world: Dictionary, ext: Dictionary = {}) -> void:
	var cfg: Dictionary = ext["cfg"] if ext.has("cfg") else default_config()
	var st: Dictionary = world["statuses"]
	st["regen"] = {"duration": 300, "healEvery": int(cfg["regenEvery"]), "heal": float(cfg["regenHeal"]), "maxStacks": 1, "stackMode": "refresh"}
	st["might"] = {"duration": 600, "damageMult": float(cfg["mightMult"]), "maxStacks": 1, "stackMode": "refresh"}
	st["ward"] = {"duration": 600, "defenseMult": float(cfg["wardMult"]), "maxStacks": 1, "stackMode": "refresh"}
	st["haste"] = {"duration": 600, "speedMult": float(cfg["hasteMult"]), "maxStacks": 1, "stackMode": "refresh"}


## Returns the hp actually restored (0 for dead / missing fighters).
static func heal(world: Dictionary, fid, amount: float) -> float:
	var f = C3.fighter_of(world, fid)
	if not _alive(f) or amount <= 0.0:
		return 0.0
	var healed: float = J.r6(minf(float(f["maxHp"]), float(f["hp"]) + amount) - float(f["hp"]))
	if healed <= 0.0:
		return 0.0
	f["hp"] = J.r6(float(f["hp"]) + healed)
	C3._emit(world, "heal", {"who": fid, "amount": healed, "hp": f["hp"]})
	return healed


static func buff(world: Dictionary, fid, id: String, duration = null) -> bool:
	var f = C3.fighter_of(world, fid)
	if f == null:
		return false
	return C3.apply_status(world, f, id, {} if duration == null else {"duration": duration})


static func _status_of(world: Dictionary, f: Dictionary, id: String) -> Variant:
	for s in f["status"]:
		if s["type"] == id:
			return s
	return null


# ---------------- invulnerability (hurtbox swap) ----------------
## Make fighter `f` unhittable (on) or hittable again (off), e.g. for a respawn grace window.
## Turning it off waits for a knockdown/getup in progress, which ends its own invulnerability.
static func set_invulnerable(ext: Dictionary, f: Dictionary, on: bool) -> void:
	var d: Dictionary = data_of(ext, f["id"])
	if not on and d["kd"] != null:
		return
	_invuln(f, d, on)


static func _invuln(f: Dictionary, data: Dictionary, on: bool) -> void:
	if on and data["saved"] == null:
		data["saved"] = {"had": f["def"].has("hurtboxes"), "v": f["def"].get("hurtboxes")}
		f["def"]["hurtboxes"] = PARK_HURT.duplicate(true)
	elif not on and data["saved"] != null:
		if data["saved"]["had"]:
			f["def"]["hurtboxes"] = data["saved"]["v"]
		else:
			f["def"].erase("hurtboxes")
		data["saved"] = null


# ---------------- knockdown ----------------
## Down for `frames` (default cfg downFrames), then getup (invulnerable too), then idle. Not for dead fighters.
static func knock_down(world: Dictionary, ext: Dictionary, fid, frames: int = -1) -> bool:
	var f = C3.fighter_of(world, fid)
	if not _alive(f):
		return false
	var d: Dictionary = data_of(ext, fid)
	_release_grabs_of(world, ext, fid)
	d["dizzy"] = 0
	d["charge"] = -1
	d["heavy"] = null
	f["move"] = null
	f["state"] = "down"
	f["stun"] = 0
	var n: int = int(_num(ext, "downFrames")) if frames < 0 else frames
	d["kd"] = {"phase": "down", "left": maxi(1, n)}
	_invuln(f, d, true)
	C3._emit(world, "knockdown", {"who": fid, "frames": n})
	return true


static func _tick_kd(world: Dictionary, ext: Dictionary, f: Dictionary, d: Dictionary) -> void:
	var kd = d["kd"]
	if kd == null:
		return
	if f["state"] == "dead":
		d["kd"] = null
		_invuln(f, d, false)
		return
	kd["left"] -= 1
	if kd["left"] > 0:
		return
	if kd["phase"] == "down":
		kd["phase"] = "getup"
		kd["left"] = maxi(1, int(_num(ext, "getupFrames")))
		f["state"] = "getup"
		C3._emit(world, "getup", {"who": f["id"], "frames": kd["left"]})
	else:
		d["kd"] = null
		f["state"] = "idle"
		f["combo"] = 0
		_invuln(f, d, false)


# ---------------- heavy attack ----------------
static func begin_charge(ext: Dictionary, fid) -> void:
	data_of(ext, fid)["charge"] = 0


static func charge_mult(world: Dictionary, ext: Dictionary, fid, move_id) -> float:
	var f = C3.fighter_of(world, fid)
	var d: Dictionary = data_of(ext, fid)
	if f == null or f["def"]["moves"].get(move_id) == null:
		return 1.0
	var hv = f["def"]["moves"][move_id].get("heavy")
	if hv == null:
		return 1.0
	var cmax: float = maxf(1.0, float(J.num(hv, "chargeMax", 30)))
	var t: float = clampf(float(maxi(0, int(d["charge"]))) / cmax, 0.0, 1.0)
	var lo: float = float(J.num(hv, "minMult", 1.0))
	return J.r6(lo + (float(J.num(hv, "maxMult", 2.0)) - lo) * t)


## Starts the heavy move (fighter must be idle/blocking) with the multiplier earned so far. The extra damage lands in after_step.
static func release_charge(world: Dictionary, ext: Dictionary, fid, move_id) -> bool:
	var f = C3.fighter_of(world, fid)
	if not _alive(f) or (f["state"] != "idle" and f["state"] != "block"):
		return false
	var mv = f["def"]["moves"].get(move_id)
	if mv == null or mv.get("heavy") == null:
		return false
	var d: Dictionary = data_of(ext, fid)
	var mult: float = charge_mult(world, ext, fid, move_id)
	d["charge"] = -1
	if not C3._start_move(world, f, move_id, "heavy"):
		return false
	d["heavy"] = {"move": move_id, "mult": mult, "knockdown": bool(mv["heavy"].get("knockdown", false))}
	return true


# ---------------- grab ----------------
## Finds the nearest hostile in reach/cone (grabs beat block) and starts the hold. Returns the victim id or null.
static func try_grab(world: Dictionary, ext: Dictionary, attacker_id, reach: float = 1.5, cone_deg: float = 90.0) -> Variant:
	var a = C3.fighter_of(world, attacker_id)
	if not _alive(a) or not ["idle", "block", "move"].has(a["state"]):
		return null
	var fwd: Array = C3.forward(a["yaw"])
	var best = null
	var best_d: float = INF
	for v in world["fighters"]:
		if not _alive(v) or not C3._hostile(world, a, v) or ["down", "getup", "grabbing", "grabbed"].has(v["state"]):
			continue
		var dx: float = float(v["pos"][0]) - float(a["pos"][0])
		var dz: float = float(v["pos"][2]) - float(a["pos"][2])
		var dist: float = sqrt(dx * dx + dz * dz)
		if dist > reach:
			continue
		if dist > 1e-6 and (fwd[0] * dx + fwd[2] * dz) / dist < cos(deg_to_rad(cone_deg) / 2.0) - 1e-9:
			continue
		if dist < best_d:
			best_d = dist
			best = v
	if best == null:
		return null
	for f: Dictionary in [a, best]:
		f["move"] = null
		f["stun"] = 0
		f["kb"] = [0.0, 0.0, 0.0]
		data_of(ext, f["id"])["dizzy"] = 0
		data_of(ext, f["id"])["charge"] = -1
	a["state"] = "grabbing"
	best["state"] = "grabbed"
	data_of(ext, best["id"])["mash"] = 0
	ext["grabs"].append({"a": a["id"], "v": best["id"], "left": int(_num(ext, "holdFrames"))})
	_pin(ext, a, best)
	C3._emit(world, "grab", {"who": a["id"], "victim": best["id"], "frames": int(_num(ext, "holdFrames"))})
	return best["id"]


static func _pin(ext: Dictionary, a: Dictionary, v: Dictionary) -> void:
	var fwd: Array = C3.forward(a["yaw"])
	var p: float = _num(ext, "pinDistance")
	v["pos"] = [float(a["pos"][0]) + fwd[0] * p, float(v["pos"][1]), float(a["pos"][2]) + fwd[2] * p]
	v["yaw"] = float(a["yaw"]) + PI
	v["kb"] = [0.0, 0.0, 0.0]


## Grabbed fighter mashes; at cfg escapeMash presses both are freed (grabber idle, victim idle).
static func mash(world: Dictionary, ext: Dictionary, fid) -> bool:
	var v = C3.fighter_of(world, fid)
	if v == null or v["state"] != "grabbed":
		return false
	var d: Dictionary = data_of(ext, fid)
	d["mash"] += 1
	if d["mash"] < int(_num(ext, "escapeMash")):
		return false
	for g in ext["grabs"].duplicate():
		if g["v"] == fid:
			_end_grab(world, ext, g, "escape")
	return true


static func _end_grab(world: Dictionary, ext: Dictionary, g: Dictionary, how: String) -> void:
	ext["grabs"].erase(g)
	var a = C3.fighter_of(world, g["a"])
	var v = C3.fighter_of(world, g["v"])
	if a != null and a["state"] == "grabbing":
		a["state"] = "idle"
	if v != null and v["state"] == "grabbed":
		v["state"] = "idle"
	C3._emit(world, how, {"who": g["v"], "by": g["a"]})


static func _release_grabs_of(world: Dictionary, ext: Dictionary, fid) -> void:
	for g in ext["grabs"].duplicate():
		if g["a"] == fid or g["v"] == fid:
			_end_grab(world, ext, g, "grab-break")


static func _tick_grabs(world: Dictionary, ext: Dictionary) -> void:
	for g in ext["grabs"].duplicate():
		var a = C3.fighter_of(world, g["a"])
		var v = C3.fighter_of(world, g["v"])
		if not _alive(a) or not _alive(v) or a["state"] != "grabbing" or v["state"] != "grabbed":
			_end_grab(world, ext, g, "grab-break")
			continue
		_pin(ext, a, v)
		g["left"] -= 1
		if g["left"] > 0:
			continue
		ext["grabs"].erase(g)
		a["state"] = "idle"
		v["state"] = "idle"
		var dmg: float = C3.apply_damage(v, _num(ext, "throwDamage"), "physical")
		a["dealt"] = J.r6(float(a["dealt"]) + dmg)
		a["hits"] += 1
		C3._emit(world, "throw", {"who": a["id"], "victim": v["id"], "damage": dmg, "hp": v["hp"]})
		if v["hp"] <= 0:
			C3._die(world, v, a["id"])
			continue
		v["kb"] = J.vmul(C3.forward(a["yaw"]), _num(ext, "throwKb"))
		knock_down(world, ext, v["id"], int(_num(ext, "throwDownFrames")))


# ---------------- stun meter ----------------
static func _add_stun(world: Dictionary, ext: Dictionary, v: Dictionary, damage: float) -> void:
	var d: Dictionary = data_of(ext, v["id"])
	d["stunIdle"] = 0
	if d["dizzy"] > 0 or not _alive(v):
		return
	d["stun"] = float(d["stun"]) + damage * _num(ext, "stunPerDamage")
	if float(d["stun"]) < _num(ext, "stunMax"):
		return
	d["stun"] = 0.0
	if v["state"] in ["down", "getup", "grabbed", "grabbing"]:
		return
	v["move"] = null
	v["state"] = "dizzy"
	v["stun"] = 0
	d["dizzy"] = int(_num(ext, "dizzyFrames"))
	C3._emit(world, "dizzy", {"who": v["id"], "frames": d["dizzy"]})


static func stun_meter(ext: Dictionary, fid) -> float:
	return float(data_of(ext, fid)["stun"])


# ---------------- per-frame hook ----------------
static func _extra_damage(world: Dictionary, e: Dictionary, amount: float) -> float:
	var a = C3.fighter_of(world, e["who"])
	var v = C3.fighter_of(world, e["victim"])
	if v == null or not _alive(v) or amount <= 0.0:
		return 0.0
	var dmg: float = C3.apply_damage(v, amount, String(e["damageType"]))
	if a != null:
		a["dealt"] = J.r6(float(a["dealt"]) + dmg)
	if v["hp"] <= 0:
		C3._die(world, v, e["who"])
	return dmg


## Call right after C3.step with the events it returned.
static func after_step(world: Dictionary, ext: Dictionary, events: Array) -> void:
	for e: Dictionary in events:
		var t: String = e["type"]
		if t != "hit" and t != "block":
			continue
		var att = C3.fighter_of(world, e["who"])
		var vic = C3.fighter_of(world, e["victim"])
		if vic == null:
			continue
		var dmg: float = float(e["damage"])
		if t == "hit" and att != null:
			var hv = data_of(ext, e["who"])["heavy"]
			if hv != null and hv["move"] == e["move"]:
				dmg += _extra_damage(world, e, (float(hv["mult"]) - 1.0) * float(e["damage"]))
				if hv["knockdown"] and not e["armored"] and _alive(vic):
					knock_down(world, ext, vic["id"])
			var might = _status_of(world, att, "might")
			if might != null:
				dmg += _extra_damage(world, e, float(e["damage"]) * (float(J.num(world["statuses"]["might"], "damageMult", 1.5)) - 1.0))
		var ward = _status_of(world, vic, "ward")
		if ward != null and _alive(vic):
			var refund: float = float(e["damage"]) * (1.0 - float(J.num(world["statuses"]["ward"], "defenseMult", 0.5)))
			refund = minf(refund, float(vic["maxHp"]) - float(vic["hp"]))
			vic["hp"] = J.r6(float(vic["hp"]) + refund)
			vic["taken"] = J.r6(float(vic["taken"]) - refund)
		if t == "hit":
			_add_stun(world, ext, vic, dmg)
	_tick_grabs(world, ext)
	for f in world["fighters"]:
		_tick_fighter(world, ext, f)


static func _tick_fighter(world: Dictionary, ext: Dictionary, f: Dictionary) -> void:
	var d: Dictionary = data_of(ext, f["id"])
	# charge: counts while idle/blocking; any interruption cancels
	if int(d["charge"]) >= 0:
		if f["state"] == "idle" or f["state"] == "block":
			d["charge"] += 1
		else:
			d["charge"] = -1
	if d["heavy"] != null and (f["move"] == null or f["move"]["id"] != d["heavy"]["move"]):
		d["heavy"] = null
	# regen
	var rg = _status_of(world, f, "regen")
	if rg != null and f["state"] != "dead":
		var every: int = int(J.num(world["statuses"]["regen"], "healEvery", 30))
		if every > 0 and int(rg["age"]) > 0 and int(rg["age"]) % every == 0:
			heal(world, f["id"], float(J.num(world["statuses"]["regen"], "heal", 1)) * float(rg["stacks"]))
	# stun decay
	if float(d["stun"]) > 0.0:
		d["stunIdle"] += 1
		if int(d["stunIdle"]) > int(_num(ext, "stunDelay")):
			d["stun"] = maxf(0.0, float(d["stun"]) - _num(ext, "stunDecay"))
	# dizzy countdown (survives being hit: hitstun/stagger is overwritten back to dizzy)
	if int(d["dizzy"]) > 0:
		if f["state"] == "dead" or f["state"] == "down" or f["state"] == "grabbed":
			d["dizzy"] = 0
		else:
			f["state"] = "dizzy"
			f["stun"] = 0
			d["dizzy"] -= 1
			if int(d["dizzy"]) == 0:
				f["state"] = "idle"
				f["combo"] = 0
				C3._emit(world, "recover", {"who": f["id"]})
	_tick_kd(world, ext, f, d)
