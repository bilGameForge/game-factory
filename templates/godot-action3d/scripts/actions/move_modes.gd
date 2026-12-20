extends RefCounted
## Movement modes: crouch (edge guard), climb (walls + mantle) and fly (double-tap jump).
## Pure and deterministic: the caller supplies probe results (ground height, wall hit, ceiling headroom).
## Covers movement.crouch, movement.climb, movement.fly.
##
## Caller loop sketch (CharacterBody3D, _physics_process(dt)):
##   var st := MoveModes.create({})                                  # once
##   if jump_pressed and MoveModes.register_jump(st, t): pass        # double-tap toggles fly
##   MoveModes.set_crouch(st, crouch_held, ceiling_headroom())       # headroom: free metres above feet
##   var probe := {"wall": hit, "normal": n, "top_y": y, "climbable": ok, "grounded": is_on_floor()}
##   if st.mode != "climb": MoveModes.try_attach(st, probe, global_position, input_dir)
##   if st.mode == "climb":
##       if jump_pressed: velocity = MoveModes.jump_off(st, probe)
##       elif MoveModes.is_mantling(st): velocity = MoveModes.mantle_velocity(st, global_position, dt)
##       else: velocity = MoveModes.climb_velocity(st, Vector2(side, up), probe, global_position)
##   elif st.mode == "fly":
##       velocity = MoveModes.fly_velocity(st, dir3, up, down, sprint); MoveModes.fly_land(st, is_on_floor(), down, global_position.y)
##   else:
##       var step := Vector3(vx, 0, vz) * dt * MoveModes.speed_mult(st)   # crouch slows
##       if st.mode == "crouch": step = MoveModes.edge_guard(st, global_position, step, ground_at)
##   move_and_slide()   # or move_and_collide(step); collider height = MoveModes.height(st, stand_h)

const MODES: PackedStringArray = ["walk", "crouch", "climb", "fly"]
const DEFAULTS: Dictionary = {
	"crouchSpeedMult": 0.4, "crouchHeightMult": 0.6, "edgeDrop": 0.5,
	"climbSpeed": 2.0, "climbSideSpeed": 1.5, "climbReach": 1.0, "climbStick": 0.5, "climbJumpPush": 4.0, "climbJumpUp": 3.0,
	"mantleHeight": 1.0, "mantleTime": 0.35, "attachDot": 0.3,
	"flySpeed": 8.0, "flySprintMult": 2.0, "flyVertSpeed": 5.0, "doubleTapWindow": 0.3, "maxHeight": 0.0, "flyLandEps": 0.05,
}
const EDGE_TRIM: float = 0.05


static func create(opts: Dictionary = {}) -> Dictionary:
	var st: Dictionary = DEFAULTS.duplicate()
	for k: Variant in opts:
		st[k] = opts[k]
	st["mode"] = "walk"
	st["phase"] = ""  # "" or "mantle" while climbing
	st["wantCrouch"] = false
	st["lastJump"] = -INF
	st["mantle"] = {}
	return st


static func _f(st: Dictionary, k: String) -> float:
	return float(st[k])


static func set_mode(st: Dictionary, mode: String) -> void:
	assert(mode in MODES, "unknown mode " + mode)
	st["mode"] = mode
	st["phase"] = ""
	st["mantle"] = {}


# ---- crouch -------------------------------------------------------------------------------------

## Crouch on/off. Releasing is refused (stays crouched) while headroom < standing height.
## headroom: free vertical metres above the feet; pass INF when unobstructed.
static func set_crouch(st: Dictionary, want: bool, headroom: float = INF, stand_h: float = 1.8) -> bool:
	if st["mode"] != "walk" and st["mode"] != "crouch":
		return false
	st["wantCrouch"] = want
	if want:
		st["mode"] = "crouch"
	elif st["mode"] == "crouch" and headroom >= stand_h:
		st["mode"] = "walk"
	return st["mode"] == "crouch"


static func speed_mult(st: Dictionary) -> float:
	return _f(st, "crouchSpeedMult") if st["mode"] == "crouch" else 1.0


static func height(st: Dictionary, stand_h: float) -> float:
	return stand_h * _f(st, "crouchHeightMult") if st["mode"] == "crouch" else stand_h


## Trim a horizontal step so the ground never drops more than edgeDrop below the current ground.
## ground_at(Vector3) -> ground y at that xz, or NAN for no ground. Axes are tested separately, so the
## body slides along an edge instead of stopping dead.
static func edge_guard(st: Dictionary, pos: Vector3, step_vec: Vector3, ground_at: Callable) -> Vector3:
	var here: float = float(ground_at.call(pos))
	if is_nan(here):
		here = pos.y
	var out: Vector3 = Vector3(step_vec.x, 0.0, step_vec.z)
	var drop: float = _f(st, "edgeDrop")
	var ok_x: Callable = func(v: Vector3) -> bool: return _supported(here, drop, ground_at, pos, v)
	while out.x != 0.0 and not ok_x.call(Vector3(out.x, 0.0, 0.0)):
		out.x = move_toward(out.x, 0.0, EDGE_TRIM)
	while out.z != 0.0 and not ok_x.call(Vector3(0.0, 0.0, out.z)):
		out.z = move_toward(out.z, 0.0, EDGE_TRIM)
	while out.x != 0.0 and out.z != 0.0 and not ok_x.call(out):
		out.x = move_toward(out.x, 0.0, EDGE_TRIM)
		out.z = move_toward(out.z, 0.0, EDGE_TRIM)
	out.y = step_vec.y
	return out


static func _supported(here: float, drop: float, ground_at: Callable, pos: Vector3, v: Vector3) -> bool:
	var g: float = float(ground_at.call(pos + v))
	return not is_nan(g) and here - g <= drop + 1e-6


# ---- climb --------------------------------------------------------------------------------------
# probe = {wall: bool, normal: Vector3 (outward, away from the wall), top_y: float, climbable: bool, grounded: bool}

static func is_mantling(st: Dictionary) -> bool:
	return st["mode"] == "climb" and st["phase"] == "mantle"


## Attach when pushing into a climbable wall (input_dir horizontal, world space). Returns true if attached.
static func try_attach(st: Dictionary, probe: Dictionary, _pos: Vector3, input_dir: Vector3) -> bool:
	if st["mode"] == "climb" or st["mode"] == "fly":
		return false
	if not (bool(probe.get("wall", false)) and bool(probe.get("climbable", false))):
		return false
	var n: Vector3 = _flat(probe.get("normal", Vector3.ZERO))
	var d: Vector3 = _flat(input_dir)
	if n == Vector3.ZERO or d == Vector3.ZERO or d.normalized().dot(-n.normalized()) < _f(st, "attachDot"):
		return false
	set_mode(st, "climb")
	return true


static func _flat(v: Vector3) -> Vector3:
	return Vector3(v.x, 0.0, v.z)


## Velocity along the wall for input (x side, y up). Detaches (mode -> walk, zero velocity) when the wall is
## lost or when moving down onto ground. Starts a mantle once the top is within reach (see mantle_velocity).
static func climb_velocity(st: Dictionary, input: Vector2, probe: Dictionary, pos: Vector3 = Vector3.ZERO) -> Vector3:
	if st["mode"] != "climb":
		return Vector3.ZERO
	if st["phase"] == "mantle":
		return Vector3.ZERO
	if not bool(probe.get("wall", false)) or not bool(probe.get("climbable", true)):
		set_mode(st, "walk")
		return Vector3.ZERO
	if input.y < 0.0 and bool(probe.get("grounded", false)):
		set_mode(st, "walk")
		return Vector3.ZERO
	var n: Vector3 = _flat(probe.get("normal", Vector3.ZERO)).normalized()
	if input.y > 0.0 and probe.has("top_y") and pos.y + _f(st, "climbReach") >= float(probe["top_y"]):
		_start_mantle(st, pos, n, float(probe["top_y"]))
		return Vector3.ZERO
	var side: Vector3 = Vector3.UP.cross(n)  # right-hand tangent along the wall
	var v: Vector3 = side * (input.x * _f(st, "climbSideSpeed")) + Vector3.UP * (input.y * _f(st, "climbSpeed"))
	return v - n * _f(st, "climbStick")


static func _start_mantle(st: Dictionary, pos: Vector3, n: Vector3, top_y: float) -> void:
	st["phase"] = "mantle"
	st["mantle"] = {"t": 0.0, "dur": _f(st, "mantleTime"), "from": pos, "to": Vector3(pos.x - n.x * 0.6, top_y, pos.z - n.z * 0.6)}


## Velocity that carries the body from its start toward the mantle target; returns to walk when done.
static func mantle_velocity(st: Dictionary, pos: Vector3, dt: float) -> Vector3:
	if not is_mantling(st):
		return Vector3.ZERO
	var m: Dictionary = st["mantle"]
	m["t"] = float(m["t"]) + dt
	var to: Vector3 = m["to"]
	if float(m["t"]) >= float(m["dur"]) or dt <= 0.0:
		var v_end: Vector3 = (to - pos) / maxf(dt, 1e-6)
		set_mode(st, "walk")
		return v_end
	var remaining: float = float(m["dur"]) - (float(m["t"]) - dt)
	# Up first, then over: vertical until the lip is reached, then horizontal.
	var delta: Vector3 = to - pos
	var up_part: Vector3 = Vector3(0.0, delta.y, 0.0)
	if delta.y > 0.05 and float(m["t"]) < float(m["dur"]) * 0.6:
		return up_part / maxf(float(m["dur"]) * 0.6 - (float(m["t"]) - dt), dt)
	return delta / maxf(remaining, dt)


## Jump while climbing: detach with a push away from the wall (and a little up).
static func jump_off(st: Dictionary, probe: Dictionary) -> Vector3:
	if st["mode"] != "climb":
		return Vector3.ZERO
	var n: Vector3 = _flat(probe.get("normal", Vector3.ZERO)).normalized()
	set_mode(st, "walk")
	return n * _f(st, "climbJumpPush") + Vector3.UP * _f(st, "climbJumpUp")


# ---- fly ----------------------------------------------------------------------------------------

static func set_fly(st: Dictionary, on: bool) -> void:
	if on:
		set_mode(st, "fly")
	elif st["mode"] == "fly":
		set_mode(st, "walk")


## Feed every jump press with the current time (s). A second press within doubleTapWindow toggles fly.
static func register_jump(st: Dictionary, time: float) -> bool:
	if time - float(st["lastJump"]) <= _f(st, "doubleTapWindow"):
		st["lastJump"] = -INF
		set_fly(st, st["mode"] != "fly")
		return true
	st["lastJump"] = time
	return false


static func fly_velocity(st: Dictionary, input_dir: Vector3, up: bool, down: bool, sprint: bool = false) -> Vector3:
	if st["mode"] != "fly":
		return Vector3.ZERO
	var h: Vector3 = _flat(input_dir)
	if h.length() > 1.0:
		h = h.normalized()
	var speed: float = _f(st, "flySpeed") * (_f(st, "flySprintMult") if sprint else 1.0)
	var vy: float = 0.0
	if up != down:
		vy = _f(st, "flyVertSpeed") * (1.0 if up else -1.0)
	return Vector3(h.x * speed, vy, h.z * speed)


## Clamp vertical velocity so the body never passes maxHeight (0 = unlimited). dt is the frame step.
static func clamp_height(st: Dictionary, vel: Vector3, y: float, dt: float) -> Vector3:
	var mh: float = _f(st, "maxHeight")
	if mh > 0.0 and dt > 0.0:
		vel.y = minf(vel.y, (mh - y) / dt)
	return vel


## Exit fly when descending (down held) and touching ground. Returns true if flight ended.
static func fly_land(st: Dictionary, grounded: bool, down: bool, _y: float = 0.0) -> bool:
	if st["mode"] == "fly" and grounded and down:
		set_mode(st, "walk")
		return true
	return false
