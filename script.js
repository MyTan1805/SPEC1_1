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
let video, faceMesh, handpose;
let predictionsFace = [], predictionsHand = [];
let isCameraReady = false;
let mlModelsLoaded = { face: false, hand: false };

let p5Canvas;
let threeScene, threeCamera, threeRenderer, humanModel;
let ads = [], questions = [];
let userInput = '', smileDetected = false, handGestureState = 'none';
let garbageParticleCount = 2000; 

// ĐÚNG: Dùng document.querySelector() ở global scope
const loadingScreen = document.querySelector('#loading-screen');
const loadingText = loadingScreen ? loadingScreen.querySelector('p') : null;
const debugPhase = document.querySelector('#phase-num');
const debugSmile = document.querySelector('#smile-status');
const debugGaze = document.querySelector('#gaze-status');
const chatContainer = document.querySelector('#chat-container');
const chatMessage = document.querySelector('#chat-message');
const userInputField = document.querySelector('#user-input');
const sendButton = document.querySelector('#send-button');
const ctaMessage = document.querySelector('#cta-message');


// ===============================================
// P5 SETUP (ASYNC FOR LOADING)
// ===============================================
async function setup() {
    p5Canvas = createCanvas(windowWidth, windowHeight);
    p5Canvas.parent('body');
    p5Canvas.position(0, 0);
    p5Canvas.style('z-index', '10'); 
    pixelDensity(1);

    video = document.getElementById('webcam-video');
    initThreeJS();
    setupInstantUI(); 

    startProgressiveLoading();
}

function draw() {
    clear(); 
    updateDebug();

    switch (currentPhase) {
        case 1: drawFakePhase1(); break; 
        case 2: drawRealPhase1(); break; 
        case 3: drawPhase2(); break; 
        case 4: drawPhase3(); break; 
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
// INSTANT UI & FAKE PHASE 1 (USING STANDARD JS)
// ===============================================
function setupInstantUI() {
    chatContainer.classList.add('active');
    chatMessage.innerHTML = "What do you want to buy?";

    sendButton.addEventListener('click', () => handleInput(userInputField.value));
    userInputField.addEventListener('keypress', e => {
        if (e.key === 'Enter') handleInput(userInputField.value);
    });

    createSimpleHuman(); 

    if(debugPhase) debugPhase.innerHTML = currentPhase + " (fake)";

    // Dòng này sẽ ẩn màn hình loading sau 1.5 giây
    setTimeout(() => {
        if (loadingScreen) loadingScreen.classList.add('hidden');
    }, 1500);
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

    const armGeo = new THREE.CylinderGeometry(0.15, 0.15, 1.2, 6);
    const leftArm = new THREE.Mesh(armGeo, material.clone());
    leftArm.position.set(-0.6, 0.9, 0);
    leftArm.rotation.z = 0.3;
    group.add(leftArm);

    const rightArm = leftArm.clone();
    rightArm.position.x = 0.6;
    rightArm.rotation.z = -0.3;
    group.add(rightArm);

    const legGeo = new THREE.CylinderGeometry(0.2, 0.2, 1.4, 6);
    const leftLeg = new THREE.Mesh(legGeo, material.clone());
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

    chatMessage.innerHTML = `You want: <span style="color:#ff0">${userInput}</span>?`;
    userInputField.value = '';
    ctaMessage.innerHTML = pickRandom(["BUY NOW!", "LIMITED OFFER!", "YOU DESERVE IT!"]);
    ctaMessage.style.display = 'block';

    for (let i = 0; i < 8; i++) {
        ads.push({
            text: userInput.toUpperCase(),
            x: random(width), y: random(height),
            vx: random(-3, 3), vy: random(-3, 3),
            size: random(20, 50), alpha: 255,
            flash: random() > 0.5
        });
    }

    if (currentPhase === 1) {
        currentPhase = 2; 
        if(debugPhase) debugPhase.innerHTML = currentPhase;
    }
}

async function startProgressiveLoading() {
    if (loadingText) loadingText.innerHTML = 'Requesting camera...';

    let p5video = createCapture(VIDEO, () => {
        console.log("Camera access granted!");
        isCameraReady = true;

        p5video.hide(); 
        
        video.srcObject = p5video.elt.srcObject;
        video.play();

        if (loadingText) loadingText.innerHTML = 'Camera ready. Loading Face AI...';
        loadFaceMesh(); 
    });
}

async function loadFaceMesh() {
    try {
        faceMesh = await ml5.faceMesh(video, { maxFaces: 1, detectionConfidence: 0.8 });
        faceMesh.on('face', results => {
            predictionsFace = results;
            if (!mlModelsLoaded.face) { 
                 mlModelsLoaded.face = true;
                 console.log("FaceMesh model loaded successfully.");
                 if (loadingText) loadingText.innerHTML = 'Face AI loaded. Ready for real interaction!';
                 checkAllReady();
            }
            if (currentPhase === 2 && results.length > 0) detectSmile(results[0]);
            if (currentPhase === 3 && results.length > 0) updateGaze(results[0]);
        });
    } catch (err) {
        console.error("FaceMesh load failed:", err);
    }
}

async function loadHandpose() {
    if (mlModelsLoaded.hand) return;
    if (loadingText) loadingText.innerHTML = 'Loading Hand AI for release phase...';
    try {
        handpose = await ml5.handpose(video, { detectionConfidence: 0.8 });
        handpose.on('predict', results => {
            predictionsHand = results;
            if (currentPhase === 4 && results.length > 0) detectHandGesture(results[0]);
        });
        mlModelsLoaded.hand = true;
        if (loadingText) loadingText.innerHTML = 'All AI loaded!';
    } catch (err) {
        console.error("Handpose load failed:", err);
    }
}

function checkAllReady() {
    if (isCameraReady && mlModelsLoaded.face && currentPhase === 2) {
        console.log("Ready for real Phase 1!");
    }
}

function drawRealPhase1() {
    drawFakePhase1();
}

function detectSmile(face) {
    if (smileDetected || !face || !face.scaledMesh) return;
    const p = face.scaledMesh;
    const left = p[61], right = p[291], nose = p[1], chin = p[152];
    const mouthW = dist(left[0], left[1], right[0], right[1]);
    const faceH = dist(nose[0], nose[1], chin[0], chin[1]);
    const ratio = mouthW / faceH;

    if(debugSmile) debugSmile.innerHTML = ratio > 0.55 ? 'YES' : 'NO';
    if (ratio > 0.55) {
        smileDetected = true;
        setTimeout(() => goToPhase(3), 1000); 
    }
}

function goToPhase(phase) {
    currentPhase = phase;
    if(debugPhase) debugPhase.innerHTML = currentPhase;
    chatContainer.classList.remove('active');
    ctaMessage.style.display = 'none';
    ads = []; questions = [];

    if (phase === 3) setupPhase2();
    if (phase === 4) setupPhase3();
}

function setupPhase2() {
    humanModel.traverse(c => { if (c.isMesh && c.material) c.material.color.set(0x00aaff); });
    const qs = [ "Do you need it?", "Who benefits?", "Is this happiness?", "What are you avoiding?", "Where does it end?" ];
    qs.forEach((t, i) => {
        setTimeout(() => {
            questions.push({ text: t, x: random(100, width - 100), y: random(100, height - 100), alpha: 255, scale: 1 });
        }, i * 800);
    });
    setTimeout(() => goToPhase(4), 20000); 
}

function drawPhase2() {
    if (humanModel) humanModel.rotation.y += 0.002;
    let gazeX = width / 2, gazeY = height / 2;
    if (predictionsFace.length > 0 && predictionsFace[0].scaledMesh) {
        const f = predictionsFace[0].scaledMesh;
        gazeX = map(f[473][0], 0, video.width, width, 0); 
        gazeY = map(f[473][1], 0, video.height, 0, height);
        if(debugGaze) debugGaze.innerHTML = 'YES';
    } else {
        if(debugGaze) debugGaze.innerHTML = 'NO';
    }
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
    await loadHandpose(); 
    threeScene.remove(humanModel);
    createSkeleton();
    createGarbage();
    handGestureState = 'none';
}

function createSkeleton() {
    const skeleton = humanModel.clone();
    skeleton.traverse(c => {
        if (c.isMesh) c.material = new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true });
    });
    threeScene.add(skeleton);
    humanModel = skeleton;
}

function createGarbage() {
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(garbageParticleCount * 3);
    const vel = [];
    for (let i = 0; i < garbageParticleCount; i++) {
        pos[i * 3 + 0] = (Math.random() - 0.5) * 20;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 20;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 20;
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
        for (let i = 0; i < garbageParticleCount; i++) {
            pos[i * 3 + 0] += vel[i].x;
            pos[i * 3 + 1] += vel[i].y;
            pos[i * 3 + 2] += vel[i].z;
            if (Math.abs(pos[i * 3 + 0]) > 10) vel[i].x *= -1;
            if (Math.abs(pos[i * 3 + 1]) > 10) vel[i].y *= -1;
            if (Math.abs(pos[i * 3 + 2]) > 10) vel[i].z *= -1;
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
            if(humanModel) threeScene.remove(humanModel);
            setTimeout(() => location.reload(), 2000); 
            return;
        }
        if (humanModel) {
            humanModel.scale.setScalar(1 - prog * 0.5);
            humanModel.traverse(c => { if (c.isMesh && c.material) c.material.opacity = 1 - prog; });
        }
    }, 16);
}

function initThreeJS() {
    threeScene = new THREE.Scene();
    threeCamera = new THREE.PerspectiveCamera(75, windowWidth / windowHeight, 0.1, 100);
    threeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    threeRenderer.setSize(windowWidth, windowHeight);
    threeRenderer.setClearColor(0x000000, 0); 
    document.getElementById('three-container').appendChild(threeRenderer.domElement);
    threeCamera.position.z = 5;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1);
    threeScene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
    dirLight.position.set(1, 1, 1);
    threeScene.add(dirLight);
}

function pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function updateDebug() {
    if (!debugPhase || !debugSmile || !debugGaze) return; 
    debugPhase.innerHTML = currentPhase;
    debugSmile.innerHTML = smileDetected ? 'YES' : 'NO';
    debugGaze.innerHTML = (predictionsFace.length > 0) ? 'YES' : 'NO';
}