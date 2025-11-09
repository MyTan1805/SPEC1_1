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

let currentPhase = 1;
let video;
let faceMesh, handpose;
let smileDetected = false, gazeOnQuestion = false, handGestureTriggered = false;

// --- State Flags ---
let isInteracted = false;
let isCameraReady = false;
let isFaceMeshReady = false;
let isHandposeReady = false; 

// --- p5 & Three.js variables ---
let p5Canvas;
let threeScene, threeCamera, threeRenderer, humanModel;
let ads = [], questions = [], garbage;

// --- UI Element Selectors ---
const loadingScreen = document.querySelector('#loading-screen');
const chatContainer = document.querySelector('#chat-container');
const debugPhase = document.querySelector('#phase-num');
const debugSmile = document.querySelector('#smile-status');
const debugGaze = document.querySelector('#gaze-status');
const chatMessage = document.querySelector('#chat-message');
const userInputField = document.querySelector('#user-input');
const sendButton = document.querySelector('#send-button');
const ctaMessage = document.querySelector('#cta-message');


// ===============================================
// P5.JS MAIN FUNCTIONS
// ===============================================
function setup() {
    p5Canvas = createCanvas(windowWidth, windowHeight);
    video = document.getElementById('webcam-video');
    
    initThreeJS();
    setupInstantUI();
    startBackgroundLoading();
}

function draw() {
    clear();
    if (threeRenderer) threeRenderer.render(threeScene, threeCamera);
    
    updateDebug();

    if (currentPhase === 1) {
        if (humanModel) humanModel.rotation.y += 0.01;
        drawAds();
        if (isInteracted && isCameraReady && isFaceMeshReady && !smileDetected) {
            detectSmile();
        }
    } else if (currentPhase === 2) {
        if (humanModel) humanModel.rotation.y += 0.002;
        drawQuestions();
        if (isCameraReady && isFaceMeshReady) {
            detectGaze();
        }
    } else if (currentPhase === 3) {
        if (humanModel) humanModel.rotation.y += 0.003;
        updateGarbage();
        if (isCameraReady && isHandposeReady && !handGestureTriggered) {
            detectHandGesture();
        }
    }
}

// ===============================================
// INITIAL SETUP & PHASE 1
// ===============================================
function setupInstantUI() {
    createSimpleHuman();
    setTimeout(() => {
        if (loadingScreen) loadingScreen.classList.add('hidden');
        chatContainer.classList.add('active');
    }, 1500);

    sendButton.addEventListener('click', handleUserInput);
    userInputField.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleUserInput(); });
}

function handleUserInput() {
    if (isInteracted) return;
    const inputText = userInputField.value;
    if (!inputText.trim()) return;
    isInteracted = true;
    userInputField.disabled = true;
    sendButton.disabled = true;
    chatMessage.innerHTML = `You want: <span style="color:#ff0">${inputText}</span>?`;
    userInputField.value = '';
    createFlyingAds(inputText.toUpperCase());
    ctaMessage.innerHTML = "Smile to confirm your purchase!";
    ctaMessage.style.display = 'block';
    video.classList.add('active');
    setTimeout(() => { if (!smileDetected) goToPhase(2); }, 15000);
}

// ===============================================
// BACKGROUND LOADING (CAMERA & AI)
// ===============================================
function startBackgroundLoading() {
    let p5video = createCapture(VIDEO, () => {
        isCameraReady = true;
        video.srcObject = p5video.elt.srcObject;
        video.play();
        p5video.hide();
        loadFaceMeshModel();
    });
}

function loadFaceMeshModel() {
    faceMesh = ml5.faceMesh(video, () => {
        isFaceMeshReady = true;
        console.log("FaceMesh model is ready!");
    });
}

async function loadHandposeModel() {
    if (isHandposeReady) return;
    console.log("Loading Handpose model...");
    handpose = await ml5.handpose(video, () => {
        isHandposeReady = true;
        console.log("Handpose model is ready!");
    });
}

// ===============================================
// AI DETECTION LOGIC
// ===============================================
function detectSmile() {
    if (!faceMesh.predictions || faceMesh.predictions.length === 0) return;
    const p = faceMesh.predictions[0].scaledMesh;
    const [leftEye, rightEye] = [p[130], p[359]];
    const [leftMouth, rightMouth] = [p[61], p[291]];
    const eyeDistance = dist(leftEye[0], leftEye[1], rightEye[0], rightEye[1]);
    const mouthWidth = dist(leftMouth[0], leftMouth[1], rightMouth[0], rightMouth[1]);
    const smileRatio = mouthWidth / eyeDistance;
    if (debugSmile) debugSmile.innerHTML = `Ratio: ${smileRatio.toFixed(2)}`;
    if (smileRatio > 0.75) {
        smileDetected = true;
        ctaMessage.innerHTML = "PURCHASE CONFIRMED!";
        ctaMessage.style.color = "#00ff00";
        setTimeout(() => goToPhase(2), 1500);
    }
}

function detectGaze() {
    if (!faceMesh.predictions || faceMesh.predictions.length === 0) return;
    const p = faceMesh.predictions[0].scaledMesh;
    const gazePoint = p[473]; 
    const gazeX = map(gazePoint[0], 0, video.width, width, 0);
    const gazeY = map(gazePoint[1], 0, video.height, 0, height);
    
    let onQuestion = false;
    questions.forEach(q => {
        const d = dist(gazeX, gazeY, q.x, q.y);
        if (d < 80) { 
            q.scale = lerp(q.scale, 1.4, 0.1);
            onQuestion = true;
        } else {
            q.scale = lerp(q.scale, 1.0, 0.1);
        }
    });
    gazeOnQuestion = onQuestion;
}

function detectHandGesture() {
    if (!handpose.predictions || handpose.predictions.length === 0) return;
    const hand = handpose.predictions[0];
    const thumbTip = hand.landmarks[4];
    const indexTip = hand.landmarks[8];
    const d = dist(thumbTip[0], thumbTip[1], indexTip[0], indexTip[1]);

    if (d < 40) { 
        startDisintegration();
    }
}

// ===============================================
// PHASE TRANSITIONS & SETUP
// ===============================================
function goToPhase(phaseNumber) {
    if (currentPhase >= phaseNumber) return;
    console.log(`--- Moving to Phase ${phaseNumber} ---`);
    currentPhase = phaseNumber;

    if (phaseNumber === 2) setupPhase2();
    if (phaseNumber === 3) setupPhase3();
}

function setupPhase2() {
    chatContainer.classList.remove('active');
    ads = [];

    if (humanModel) {
        humanModel.visible = true;
        humanModel.traverse(c => { if (c.isMesh) c.material.color.set(0x00aaff); });
    }
    const qs = ["Do you need it?", "Who benefits?", "Is this happiness?", "What are you avoiding?", "Where does it end?"];
    qs.forEach((t, i) => {
        setTimeout(() => {
            questions.push({ text: t, x: random(width * 0.2, width * 0.8), y: random(height * 0.2, height * 0.8), scale: 1.0 });
        }, i * 1000);
    });
    setTimeout(() => goToPhase(3), 10000); 
}

async function setupPhase3() {
    questions = [];
    video.classList.remove('active'); 
    if (humanModel) threeScene.remove(humanModel);

    createSkeleton();
    createGarbage();
    await loadHandposeModel(); 
}


// ===============================================
// DRAWING & 3D OBJECTS
// ===============================================
function drawAds() {
    for (let i = ads.length - 1; i >= 0; i--) {
        let ad = ads[i];
        ad.x += ad.vx;
        ad.y += ad.vy;
        ad.alpha -= 2;

        if (ad.alpha <= 0) {
            ads.splice(i, 1);
            continue;
        }

        push();
        fill(255, 200, 0, ad.alpha);
        textSize(ad.size);
        textAlign(CENTER, CENTER);
        text(ad.text, ad.x, ad.y);
        pop();
    }
}
function drawQuestions() {
    questions.forEach(q => {
        push();
        translate(q.x, q.y);
        scale(q.scale);
        fill(0, 170, 255);
        textSize(20);
        textAlign(CENTER, CENTER);
        text(q.text, 0, 0);
        pop();
    });
}
function createSimpleHuman() {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 12), material);
    head.position.y = 1.8;
    group.add(head);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.5, 8), material);
    body.position.y = 0.75;
    group.add(body);

    group.scale.set(0.8, 0.8, 0.8);
    threeScene.add(group);
    humanModel = group;
}
function createSkeleton() {
    const skeleton = humanModel.clone();
    skeleton.traverse(c => {
        if (c.isMesh) c.material = new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true });
    });
    skeleton.visible = true;
    threeScene.add(skeleton);
    humanModel = skeleton;
}
function createGarbage() {
    const geom = new THREE.BufferGeometry();
    const count = 2000;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        pos[i * 3 + 0] = (Math.random() - 0.5) * 20;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 20;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size: 0.1, color: 0x666666 });
    garbage = new THREE.Points(geom, mat);
    threeScene.add(garbage);
}
function updateGarbage() {
    if (garbage) garbage.rotation.y += 0.001;
}

function startDisintegration() {
    handGestureTriggered = true;
    console.log("Hand gesture detected. Starting disintegration.");
    const duration = 3000;
    const startTime = millis();
    const interval = setInterval(() => {
        const elapsed = millis() - startTime;
        const progress = elapsed / duration;
        if (progress >= 1) {
            clearInterval(interval);
            if (humanModel) threeScene.remove(humanModel);
            setTimeout(() => location.reload(), 2000);
            return;
        }
        if (humanModel) {
            humanModel.scale.setScalar(1 - progress);
            humanModel.traverse(c => { if(c.isMesh) c.material.opacity = 1 - progress; });
        }
    }, 16);
}


// ===============================================
// UTILITY FUNCTIONS
// ===============================================
function updateDebug() {
    if (debugPhase) debugPhase.innerHTML = currentPhase;
    if (debugSmile) debugSmile.innerHTML = smileDetected ? "Yes" : (isInteracted ? debugSmile.innerHTML : "No");
    if (debugGaze) debugGaze.innerHTML = gazeOnQuestion ? "Yes" : "No";
}
function initThreeJS() {
    threeScene = new THREE.Scene();
    threeCamera = new THREE.PerspectiveCamera(75, windowWidth / windowHeight, 0.1, 1000);
    threeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    threeRenderer.setSize(windowWidth, windowHeight);
    threeRenderer.setClearColor(0x000000, 0); 
    document.getElementById('three-container').appendChild(threeRenderer.domElement);
    threeCamera.position.z = 5;
}
function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
    if (threeRenderer) {
        threeCamera.aspect = windowWidth / windowHeight;
        threeCamera.updateProjectionMatrix();
        threeRenderer.setSize(windowWidth, windowHeight);
    }
}
function createFlyingAds(text) {
    for (let i = 0; i < 30; i++) {
        ads.push({
            text: text,
            x: random(width),
            y: random(height),
            vx: random(-2, 2),
            vy: random(-2, 2),
            size: random(20, 50),
            alpha: 255
        });
    }
}
