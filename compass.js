const element = id => document.getElementById(id);
const normalize = degrees => ((degrees % 360) + 360) % 360;
const difference = (to, from) => normalize(to - from + 180) - 180;
const sensorButton = element('start-sensor');
const lockButton = element('lock-heading');
const sensorStatus = element('sensor-status');
const manualAngle = element('manual-angle');
let displayedHeading = null;
let target = null;
let manualMode = false;
let compassVisible = true;
let resumeSensor = false;
let run = 0;
let listening = false;
let watchdog = 0;
let frame = 0;
let latest = null;
let firstReadingAt = null;
let lastSector = null;
const stars = Array.from(document.querySelectorAll('.star-node'));

function track(name, values = {}) {
  if (typeof gtag === 'function') gtag('event', name, values);
}

function updateTarget() {
  const guide = element('target-guide');
  guide.hidden = target === null;
  lockButton.textContent = target === null ? 'Khóa hướng' : 'Bỏ khóa';
  lockButton.setAttribute('aria-pressed', String(target !== null));
  lockButton.disabled = target === null && displayedHeading === null;
  if (target === null) return;
  let instruction = 'Chờ số đo mới';
  if (displayedHeading !== null) {
    const delta = difference(target, displayedHeading);
    instruction = Math.abs(delta) <= 2 ? 'Đã đúng hướng' :
      'Xoay ' + (delta > 0 ? 'phải ' : 'trái ') + Math.abs(delta) + '°';
  }
  guide.textContent = 'Mục tiêu ' + target + '° · ' + instruction;
}

function renderHeading(degrees) {
  const heading = normalize(Math.round(degrees));
  const sector = getBasicDirKey(heading);
  if (displayedHeading !== heading) {
    element('compass-face').style.transform = 'rotate(' + -heading + 'deg)';
    element('hk-layer').style.transform = 'rotate(' + -heading + 'deg)';
    for (const star of stars) star.style.transform = 'translate(-50%, -50%) rotate(' + heading + 'deg)';
    element('degree-info').textContent = heading + '°';
    element('basic-direction').textContent = getBasicDirection(heading);
    element('direction-text').textContent = 'Sơn ' + getSon(heading);
  }
  displayedHeading = heading;
  if (currentSchool === 'HK' && sector !== lastSector) updateHKResults(heading);
  lastSector = sector;
  updateTarget();
}

function clearReading() {
  displayedHeading = null;
  latest = null;
  lastSector = null;
  element('degree-info').textContent = '—°';
  element('basic-direction').textContent = 'Chờ đo';
  element('direction-text').textContent = 'Hướng theo cạnh trên màn hình';
  element('compass-face').style.transform = '';
  element('hk-layer').style.transform = '';
  element('hk-layer').style.visibility = 'hidden';
  if (currentSchool === 'HK') element('result-panel').replaceChildren();
  updateTarget();
}

function stopSensor() {
  run++;
  listening = false;
  window.removeEventListener('deviceorientation', readSensor);
  window.removeEventListener('deviceorientationabsolute', readSensor);
  clearTimeout(watchdog);
  cancelAnimationFrame(frame);
  frame = 0;
  sensorButton.disabled = false;
}

function sensorFailed(reason, message) {
  stopSensor();
  resumeSensor = false;
  clearReading();
  sensorStatus.textContent = message;
  sensorButton.textContent = 'Thử đo lại';
  track('compass_sensor_error', { reason });
}

function readSensor(event) {
  if (!listening) return;
  const rotation = screen.orientation?.angle ?? window.orientation ?? 0;
  let heading;
  if (Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading >= 0) {
    if (event.webkitCompassAccuracy < 0) return;
    heading = event.webkitCompassHeading + rotation;
  } else {
    if (!(event.absolute || event.type === 'deviceorientationabsolute') || !Number.isFinite(event.alpha)) return;
    heading = rotation - event.alpha;
  }
  const first = firstReadingAt === null;
  if (first) {
    firstReadingAt = performance.now();
    track('compass_heading_ready', { elapsed_ms: Math.round(firstReadingAt - startedAt) });
    sensorStatus.textContent = 'Đang đo · Giữ máy nằm ngang, hướng cạnh trên về phía cần xem.';
  }
  element('hk-layer').style.visibility = '';
  latest = normalize(heading);
  if (!frame) frame = requestAnimationFrame(() => {
    frame = 0;
    renderHeading(latest);
  });
  clearTimeout(watchdog);
  watchdog = setTimeout(() => sensorFailed('signal_lost', 'Chưa có số đo mới. Hãy xoay nhẹ máy rồi thử đo lại.'), 15000);
}

let startedAt = 0;
async function startSensor() {
  stopSensor();
  clearReading();
  const attempt = run;
  resumeSensor = true;
  const api = window.DeviceOrientationEvent;
  startedAt = performance.now();
  firstReadingAt = null;
  track('compass_measure_start');
  if (!window.isSecureContext || !api) {
    const message = !window.isSecureContext ? 'Hãy mở bằng HTTPS để dùng cảm biến.' : 'Thiết bị này chưa hỗ trợ đo hướng. Bạn có thể tra góc thủ công bên dưới.';
    sensorFailed('unavailable', message);
    return;
  }
  sensorButton.disabled = true;
  sensorButton.textContent = 'Đang kết nối';
  try {
    if (typeof api.requestPermission === 'function') {
      sensorStatus.textContent = 'Cho phép truy cập cảm biến để đo hướng.';
      const permission = await api.requestPermission(true);
      if (attempt !== run) return;
      if (permission !== 'granted') {
        sensorFailed('permission_denied', 'Quyền cảm biến đang tắt. Bật lại trong cài đặt trình duyệt hoặc tra góc thủ công.');
        return;
      }
    }
    listening = true;
    sensorStatus.textContent = 'Đang tìm hướng. Đặt máy nằm ngang và xoay nhẹ.';
    sensorButton.textContent = 'Dừng đo';
    sensorButton.disabled = false;
    window.addEventListener('deviceorientationabsolute', readSensor);
    window.addEventListener('deviceorientation', readSensor);
    watchdog = setTimeout(() => sensorFailed('no_heading', 'Chưa đọc được hướng Bắc. Kiểm tra quyền cảm biến hoặc chọn tra góc thủ công.'), 6000);
  } catch {
    if (attempt === run) sensorFailed('permission_error', 'Trình duyệt chưa cho phép đo. Hãy kiểm tra quyền rồi thử lại.');
  }
}

sensorButton.addEventListener('click', () => {
  if (!listening) { startSensor(); return; }
  resumeSensor = false;
  stopSensor();
  clearReading();
  sensorButton.textContent = 'Bật la bàn';
  sensorStatus.textContent = 'Đã dừng đo.';
});

lockButton.addEventListener('click', () => {
  target = target === null ? displayedHeading : null;
  if (target !== null) track('compass_target_lock', { mode: manualMode ? 'manual' : 'sensor' });
  updateTarget();
});

function showManualAngle() {
  if (!manualMode) return;
  const angle = manualAngle.valueAsNumber;
  if (!Number.isInteger(angle) || angle < 0 || angle > 359) {
    clearReading();
    sensorStatus.textContent = 'Nhập số nguyên từ 0 đến 359 độ.';
    return;
  }
  element('manual-range').value = angle;
  element('hk-layer').style.visibility = '';
  sensorStatus.textContent = 'Đang tra theo góc bạn nhập.';
  renderHeading(angle);
}
manualAngle.addEventListener('input', showManualAngle);
element('manual-range').addEventListener('input', event => {
  manualAngle.value = event.target.value;
  showManualAngle();
});
element('change-mode').addEventListener('click', () => {
  manualMode = !manualMode;
  resumeSensor = false;
  target = null;
  stopSensor();
  clearReading();
  element('manual-controls').hidden = !manualMode;
  sensorButton.hidden = manualMode;
  element('mode-label').textContent = manualMode ? 'Thủ công' : 'Cảm biến';
  element('change-mode').textContent = manualMode ? 'Chuyển sang cảm biến' : 'Tra góc thủ công';
  if (manualMode) {
    track('compass_manual_open');
    showManualAngle();
  } else {
    sensorButton.textContent = 'Bật la bàn';
    sensorStatus.textContent = 'Đặt máy nằm ngang để đo hướng.';
  }
});

function compassTabChanged(id) {
  compassVisible = id === 'laban';
  if (manualMode) return;
  if (!compassVisible || document.hidden) {
    stopSensor();
    clearReading();
    sensorButton.textContent = 'Bật la bàn';
    sensorStatus.textContent = 'Đặt máy nằm ngang để đo hướng.';
  } else if (resumeSensor && !listening && typeof window.DeviceOrientationEvent?.requestPermission !== 'function') {
    startSensor();
  }
}
document.addEventListener('visibilitychange', () => compassTabChanged(compassVisible ? 'laban' : ''));
clearReading();
element('phone-handoff').hidden = !(location.origin === 'https://degiadesigner.github.io' && location.pathname.startsWith('/la-kinh/'));
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
