// Input: keyboard (pitch/bank/throttle/gear/brake/drop/camera/boards)
// plus mouse steering (hold and move, or pointer position), wheel
// throttle and click targets for boards. Both paths feed one input state.

export function createInput(canvas, callbacks) {
  const keys = new Set();
  const input = {
    pitch: 0, roll: 0, throttleDelta: 0, brake: false,
    mouseActive: false, mousePitch: 0, mouseRoll: 0,
  };
  let dragging = false, dragStart = null;

  window.addEventListener("keydown", (event) => {
    if (event.repeat) { keys.add(event.code); return; }
    keys.add(event.code);
    callbacks.onAnyKey();
    switch (event.code) {
      case "Enter": callbacks.onEnter(); break;
      case "KeyM": callbacks.onToggleMissions(); break;
      case "KeyH": callbacks.onToggleHangar(); break;
      case "KeyC": callbacks.onCycleCamera(); break;
      case "KeyG": callbacks.onToggleGear(); break;
      case "Space": event.preventDefault(); callbacks.onDrop(); break;
      case "KeyP": callbacks.onTogglePause(); break;
      case "KeyR": callbacks.onBuyNextRefit(); break;
      case "Tab": event.preventDefault(); callbacks.onBuyNextRefit(); break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4":
        callbacks.onPickAircraft(Number(event.code.slice(-1)) - 1); break;
      case "ArrowUp": case "ArrowDown":
        if (callbacks.boardOpen()) { event.preventDefault(); callbacks.onBoardMove(event.code === "ArrowDown" ? 1 : -1); }
        break;
      case "Escape": callbacks.onCloseBoards(); break;
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointerdown", (event) => {
    callbacks.onAnyKey();
    dragging = true;
    dragStart = { x: event.clientX, y: event.clientY };
    input.mouseActive = true;
    canvas.setPointerCapture(event.pointerId);
    callbacks.onCanvasClick(event.clientX, event.clientY);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging || !dragStart) return;
    const dx = (event.clientX - dragStart.x) / 190;
    const dy = (event.clientY - dragStart.y) / 170;
    input.mouseRoll = Math.max(-1, Math.min(1, dx));
    input.mousePitch = Math.max(-1, Math.min(1, -dy)); // pull back to climb
  });
  const endDrag = () => {
    dragging = false; dragStart = null;
    input.mouseActive = false; input.mousePitch = 0; input.mouseRoll = 0;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    callbacks.onAnyKey();
    input.throttleDelta += event.deltaY < 0 ? 0.09 : -0.09;
  }, { passive: false });

  // Called once per frame; merges keyboard and mouse into flight axes.
  function poll(dt) {
    let pitch = 0, roll = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) pitch += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) pitch -= 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) roll -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) roll += 1;
    if (keys.has("ShiftLeft") || keys.has("ShiftRight")) input.throttleDelta += dt * 0.55;
    if (keys.has("ControlLeft") || keys.has("ControlRight")) input.throttleDelta -= dt * 0.55;
    if (input.mouseActive) { pitch += input.mousePitch; roll += input.mouseRoll; }
    input.pitch = Math.max(-1, Math.min(1, pitch));
    input.roll = Math.max(-1, Math.min(1, roll));
    input.brake = keys.has("KeyB");
    return input;
  }
  function consumeThrottleDelta() {
    const d = input.throttleDelta;
    input.throttleDelta = 0;
    return d;
  }
  return { poll, consumeThrottleDelta, keys };
}
