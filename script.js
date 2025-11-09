// ===============================================
// GROK-OPTIMIZED SCRIPT.JS: PROGRESSIVE LOAD + ASYNC
// ===============================================
// Key Improvements:
// - Async loading for ML models (faceMesh first, handpose lazy in Phase 3)
// - Instant start with fake Phase 1 (no ML dependency)
// - Progress updates in loading screen
// - Reduced model options for faster load (e.g., detectionConfidence: 0.8)
// - Sequential load: Camera -> FaceMesh -> Handpose (only when needed)
// - Fallback: If load fails, stay in fake mode with timers
// - Cleaned phases: 1 (fake), 2 (real Phase1), 3 (Phase2), 4 (Phase3)
// ===============================================

let currentPhase = 1; // Start with fake Phase 1 instantly
let video, faceMesh, handpose;
let predictionsFace = [], predictionsHand = [];
let isCameraReady = false;
let mlModelsLoaded = { face: false, hand: false };

let p5Canvas;
let threeScene, threeCamera, threeRenderer, humanModel;
let ads = [], questions = [];
let userInput = '', smileDetected = false, handGestureState = 'none';

// UI Selectors
const loadingScreen = select('#loading-screen');
const loadingText = loadingScreen ? loadingScreen.querySelector('p') : null;
const debugPhase = select('#phase-num');
const debugSmile = select('#smile-status');
const debugGaze = select('#gaze-status');

// ===============================================
// P5 SETUP (ASYNC FOR LOADING)
// ===============================================
async function setup() {
  p5Canvas = createCanvas(windowWidth, windowHeight);
  p5Canvas.parent('body');
  p5Canvas.position(0, 0);
  pixelDensity(1);

  video = document.getElementById('webcam-video');
  initThreeJS();
  setupInstantUI(); // Instant UI & fake Phase 1

  // Start progressive loading in background
  startProgressiveLoading();
}

function draw() {
  clear();
  updateDebug();

  switch (currentPhase) {
    case 1: drawFakePhase1(); break; // Fake consume
    case 2: drawRealPhase1(); break; // Real consume with smile detect
    case 3: drawPhase2(); break; // Reflect with gaze
    case 4: drawPhase3(); break; // Release with hand
  }

  if (threeRenderer) threeRenderer.render(threeScene, threeCamera);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  if (threeCamera) {
    threeCamera.aspect = windowWidth / windowHeight;
    threeCamera.updateProjectionMatrix();
    threeRenderer.setSize(windowWidth, windowHeight);
  }
}

// ===============================================
// INSTANT UI & FAKE PHASE 1
// ===============================================
function setupInstantUI() {
  const chatContainer = select('#chat-container');
  chatContainer.addClass('active');
  select('#chat-message').html("What do you want to buy?");

  const sendBtn = select('#send-button');
  const input = select('#user-input');
  sendBtn.mousePressed(() => handleInput(input.value()));
  input.elt.addEventListener('keypress', e => {
    if (e.key === 'Enter') handleInput(input.value());
  });

  createSimpleHuman(); // Instant 3D model

  debugPhase.html(currentPhase + " (fake)");

  // Hide loading after 1s (even if not ready)
  setTimeout(() => {
    if (loadingScreen) loadingScreen.addClass('hidden');
  }, 1000);
}

function createSimpleHuman() {
  const group = new THREE.Group();

  // Head
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true })
  );
  head.position.y = 1.8;
  group.add(head);

  // Body
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.5, 1.5, 8),
    new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true })
  );
  body.position.y = 0.75;
  group.add(body);

  // Arms & Legs (simplified)
  const armGeo = new THREE.CylinderGeometry(0.15, 0.15, 1.2, 6);
  const leftArm = new THREE.Mesh(armGeo, body.material.clone());
  leftArm.position.set(-0.6, 0.9, 0);
  leftArm.rotation.z = 0.3;
  group.add(leftArm);

  const rightArm = leftArm.clone();
  rightArm.position.x = 0.6;
  rightArm.rotation.z = -0.3;
  group.add(rightArm);

  const legGeo = new THREE.CylinderGeometry(0.2, 0.2, 1.4, 6);
  const leftLeg = new THREE.Mesh(legGeo, body.material.clone());
  leftLeg.position.set(-0.3, -0.6, 0);
  group.add(leftLeg);

  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.3;
  group.add(rightLeg);

  group.scale.set(0.8, 0.8, 0.8);
  threeScene.add(group);
  humanModel = group;
}

function drawFakePhase1() {
  if (humanModel) humanModel.rotation.y += 0.01;

  for (let i = ads.length - 1; i >= 0; i--) {
    let a = ads[i];
    a.x += a.vx; a.y += a.vy; a.alpha -= 3;
    if (a.alpha <= 0 || a.x < -100 || a.x > width + 100 || a.y < -100 || a.y > height + 100) {
      ads.splice(i, 1); continue;
    }

    push();
    translate(a.x, a.y);
    rotate(frameCount * 0.01);
    fill(255, 200, 0, a.alpha);
    if (frameCount % 30 < 15) fill(255, 255, 100, a.alpha);
    textSize(a.size); textAlign(CENTER, CENTER);
    text(a.text, 0, 0);
    pop();
  }
}

function handleInput(text) {
  if (!text.trim() || currentPhase > 2) return;
  userInput = text.trim();

  select('#chat-message').html(`You want: <span style="color:#ff0">${userInput}</span>?`);
  select('#user-input').value('');
  select('#cta-message').html(pickRandom(["BUY NOW!", "LIMITED OFFER!", "YOU DESERVE IT!"]));
  select('#cta-message').style('display', 'block');

  // Create ads (works in both fake & real)
  for (let i = 0; i < 8; i++) {
    ads.push({
      text: userInput.toUpperCase(),
      x: random(width), y: random(height),
      vx: random(-3, 3), vy: random(-3, 3),
      size: random(20, 50), alpha: 255,
      flash: random() > 0.5
    });
  }

  // Trigger real loading after first interaction
  if (currentPhase === 1) {
    currentPhase = 2; // Switch to real Phase 1
    debugPhase.html(currentPhase);
    // ML loading already started in background
  }
}

// ===============================================
// PROGRESSIVE LOADING (ASYNC & SEQUENTIAL)
// ===============================================
async function startProgressiveLoading() {
  if (loadingText) loadingText.html('Requesting camera...');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = stream;
    video.play();
    video.onloadedmetadata = () => {
      isCameraReady = true;
      if (loadingText) loadingText.html('Camera ready. Loading Face AI...');
      loadFaceMesh(); // Load face first (for Phase 1-2)
    };
  } catch (err) {
    alert("Camera access required for full experience.");
    // Fallback: Stay in fake mode with timer transitions
    setTimeout(() => goToPhase(3), 15000); // Auto to Phase 2 after 15s
  }
}

async function loadFaceMesh() {
  try {
    faceMesh = await ml5.faceMesh({ maxFaces: 1, detectionConfidence: 0.8 }); // Reduced for speed
    faceMesh.on('face', results => {
      predictionsFace = results;
      if (currentPhase === 2 && results.length > 0) detectSmile(results[0]);
      if (currentPhase === 3 && results.length > 0) updateGaze(results[0]);
    });
    mlModelsLoaded.face = true;
    if (loadingText) loadingText.html('Face AI loaded. Ready for real interaction!');
    checkAllReady();
  } catch (err) {
    console.error("FaceMesh load failed:", err);
  }
}

async function loadHandpose() {
  if (mlModelsLoaded.hand) return;
  if (loadingText) loadingText.html('Loading Hand AI for release phase...');
  try {
    handpose = await ml5.handpose({ detectionConfidence: 0.8 }); // Reduced for speed
    handpose.on('predict', results => {
      predictionsHand = results;
      if (currentPhase === 4 && results.length > 0) detectHandGesture(results[0]);
    });
    mlModelsLoaded.hand = true;
    if (loadingText) loadingText.html('All AI loaded!');
  } catch (err) {
    console.error("Handpose load failed:", err);
  }
}

function checkAllReady() {
  if (isCameraReady && mlModelsLoaded.face && currentPhase === 2) {
    console.log("Ready for real Phase 1!");
    // Already in Phase 2 (real Phase 1)
  }
}

// ===============================================
// REAL PHASES
// ===============================================
function drawRealPhase1() {
  drawFakePhase1(); // Reuse ad drawing (enhanced in real)
  // Additional real effects if needed
}

function detectSmile(face) {
  if (smileDetected) return;
  const p = face.scaledMesh;
  const left = p[61], right = p[291], nose = p[1], chin = p[152];
  const mouthW = dist(left[0], left[1], right[0], right[1]);
  const faceH = dist(nose[0], nose[1], chin[0], chin[1]);
  const ratio = mouthW / faceH;

  debugSmile.html(ratio > 0.55 ? 'YES' : 'NO'); // Adjusted threshold
  if (ratio > 0.55) {
    smileDetected = true;
    setTimeout(() => goToPhase(3), 1000); // To Phase 2
  }
}

function goToPhase(phase) {
  currentPhase = phase;
  debugPhase.html(currentPhase);
  select('#chat-container').removeClass('active');
  select('#cta-message').style('display', 'none');
  ads = []; questions = [];

  if (phase === 3) setupPhase2();
  if (phase === 4) setupPhase3();
}

function setupPhase2() {
  humanModel.traverse(c => { if (c.material) c.material.color.set(0x00aaff); });

  const qs = [
    "Do you need it?", "Who benefits?", "Is this happiness?",
    "What are you avoiding?", "Where does it end?"
  ];
  qs.forEach((t, i) => {
    setTimeout(() => {
      questions.push({ text: t, x: random(100, width-100), y: random(100, height-100), alpha: 255, scale: 1 });
    }, i * 800);
  });

  setTimeout(() => goToPhase(4), 20000); // Auto to Phase 3 after 20s
}

function drawPhase2() {
  if (humanModel) humanModel.rotation.y += 0.002;

  let gazeX = width/2, gazeY = height/2;
  if (predictionsFace.length > 0) {
    const f = predictionsFace[0].scaledMesh;
    gazeX = map((f[33][0] + f[263][0]) / 2, 0, video.width, 0, width); // Eye centers
    gazeY = map((f[33][1] + f[263][1]) / 2, 0, video.height, 0, height);
    debugGaze.html('YES');
  } else debugGaze.html('NO');

  questions.forEach(q => {
    const d = dist(gazeX, gazeY, q.x, q.y);
    q.scale = lerp(q.scale, d < 80 ? 1.4 : 1, 0.1);

    push();
    translate(q.x, q.y);
    scale(q.scale);
    fill(0, 170, 255, q.alpha);
    textSize(20); textAlign(CENTER, CENTER);
    text(q.text, 0, 0);
    pop();
  });
}

async function setupPhase3() {
  await loadHandpose(); // Lazy load handpose here
  threeScene.remove(humanModel);
  createSkeleton();
  createGarbage();
  handGestureState = 'none';
}

function createSkeleton() {
  const skeleton = humanModel.clone();
  skeleton.traverse(c => {
    if (c.material) c.material = new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true });
  });
  threeScene.add(skeleton);
  humanModel = skeleton; // Reuse variable for simplicity
}

function createGarbage() {
  const geom = new THREE.BufferGeometry();
  const count = 2000;
  const pos = new Float32Array(count * 3);
  const vel = [];
  for (let i = 0; i < count; i++) {
    pos[i*3] = (Math.random() - 0.5) * 20;
    pos[i*3+1] = (Math.random() - 0.5) * 20;
    pos[i*3+2] = (Math.random() - 0.5) * 20;
    vel.push({ x: (Math.random() - 0.5) * 0.02, y: (Math.random() - 0.5) * 0.02, z: (Math.random() - 0.5) * 0.02 });
  }
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size: 0.1, color: 0x666666, transparent: true, opacity: 0.7 });
  const garbage = new THREE.Points(geom, mat);
  garbage.userData.vel = vel;
  threeScene.add(garbage);
}

function drawPhase3() {
  if (humanModel) humanModel.rotation.y += 0.003;

  const garbage = threeScene.children.find(c => c.type === 'Points');
  if (garbage) {
    const pos = garbage.geometry.attributes.position.array;
    const vel = garbage.userData.vel;
    for (let i = 0; i < count; i++) {
      pos[i*3] += vel[i].x;
      pos[i*3+1] += vel[i].y;
      pos[i*3+2] += vel[i].z;
      // Bounce
      if (Math.abs(pos[i*3]) > 10) vel[i].x *= -1;
      if (Math.abs(pos[i*3+1]) > 10) vel[i].y *= -1;
      if (Math.abs(pos[i*3+2]) > 10) vel[i].z *= -1;
    }
    garbage.geometry.attributes.position.needsUpdate = true;
  }
}

function detectHandGesture(hand) {
  const thumb = hand.landmarks[4], index = hand.landmarks[8];
  const d = dist(thumb[0], thumb[1], index[0], index[1]);

  if (handGestureState === 'none' && d < 40) handGestureState = 'pinch';
  else if (handGestureState === 'pinch' && d > 80) {
    handGestureState = 'release';
    startDisintegration();
  }
}

function startDisintegration() {
  let start = millis();
  const duration = 3000;
  const interval = setInterval(() => {
    const prog = (millis() - start) / duration;
    if (prog >= 1) {
      clearInterval(interval);
      threeScene.remove(humanModel);
      setTimeout(() => location.reload(), 2000); // Reset after release
      return;
    }
    humanModel.scale.setScalar(1 - prog * 0.5);
    humanModel.traverse(c => { if (c.material) c.material.opacity = 1 - prog; });
  }, 16);
}

// ===============================================
// THREE.JS SETUP
// ===============================================
function initThreeJS() {
  threeScene = new THREE.Scene();
  threeCamera = new THREE.PerspectiveCamera(75, windowWidth / windowHeight, 0.1, 100);
  threeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  threeRenderer.setSize(windowWidth, windowHeight);
  document.getElementById('three-container').appendChild(threeRenderer.domElement);
  threeCamera.position.z = 5;

  const ambientLight = new THREE.AmbientLight(0xffffff, 1);
  threeScene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
  dirLight.position.set(1, 1, 1);
  threeScene.add(dirLight);
}

// ===============================================
// UTILS & FALLBACKS
// ===============================================
function select(s) { return document.querySelector(s); }
function pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function updateDebug() {
  debugPhase.html(currentPhase);
  debugSmile.html(smileDetected ? 'YES' : 'NO');
  debugGaze.html(predictionsFace.length > 0 ? 'YES' : 'NO');
}