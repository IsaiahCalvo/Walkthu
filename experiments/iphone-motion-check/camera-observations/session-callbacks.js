/** A callback retained by an old native view cannot affect a later camera session. */
function createCameraSessionCallbacks(handlers) {
  let active = true;
  const callbacks = {};
  for (const [name, handler] of Object.entries(handlers)) {
    if (typeof handler !== 'function') throw TypeError('Camera callback handler required');
    callbacks[name] = (...args) => { if (active) handler(...args); };
  }
  return { callbacks, setActive(value) { active = value === true; } };
}
module.exports = { createCameraSessionCallbacks };
