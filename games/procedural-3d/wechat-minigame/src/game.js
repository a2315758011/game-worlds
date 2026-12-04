// 游戏2微信小游戏适配实验：只验证基础渲染，不导入网页 DOM 主程序。
import '@minisheep/mini-program-polyfill-core/wechat-polyfill';
import '@minisheep/three-platform-adapter/wechat-game';
import * as THREE from 'three';
import { game } from '@minisheep/three-platform-adapter';

const { canvas, requestAnimationFrame } = game.useCanvas();
const width = canvas.width || 1280;
const height = canvas.height || 720;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min((wx.getSystemInfoSync?.().pixelRatio || 1), 2));
renderer.setSize(width, height, false);
renderer.setClearColor(0x9bc9d1, 1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc9d1);
scene.fog = new THREE.Fog(0x9bc9d1, 18, 55);

const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
camera.position.set(8, 7, 10);
camera.lookAt(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xe4f6ff, 0x526044, 2));
const sun = new THREE.DirectionalLight(0xffe3b8, 2.2);
sun.position.set(-8, 14, 9);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.MeshStandardMaterial({ color: 0x739b62, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.05;
scene.add(ground);

const island = new THREE.Mesh(
  new THREE.CylinderGeometry(7.5, 8, 1.2, 8),
  new THREE.MeshStandardMaterial({ color: 0x739b62, roughness: 0.95, flatShading: true })
);
island.position.y = -0.7;
scene.add(island);

const house = new THREE.Group();
const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 1.8), new THREE.MeshStandardMaterial({ color: 0xe1c99b }));
body.position.y = 0.75;
house.add(body);
const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1, 4), new THREE.MeshStandardMaterial({ color: 0xb96e4b }));
roof.position.y = 2;
roof.rotation.y = Math.PI / 4;
house.add(roof);
scene.add(house);

for (let i = 0; i < 8; i++) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1, 6), new THREE.MeshStandardMaterial({ color: 0x76513a }));
  trunk.position.y = 0.5;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.6, 7), new THREE.MeshStandardMaterial({ color: 0x397b54 }));
  crown.position.y = 1.65;
  tree.add(trunk, crown);
  const a = i * Math.PI / 4;
  tree.position.set(Math.cos(a) * 5, 0, Math.sin(a) * 5);
  scene.add(tree);
}

let dragging = false;
let lastX = 0;
let lastY = 0;
let yaw = Math.PI / 4;
let pitch = 0.42;
let distance = 13;

function updateCamera() {
  const cp = Math.max(0.12, Math.min(1.15, pitch));
  camera.position.set(
    Math.sin(yaw) * Math.cos(cp) * distance,
    Math.sin(cp) * distance + 1,
    Math.cos(yaw) * Math.cos(cp) * distance
  );
  camera.lookAt(0, 0.8, 0);
}
updateCamera();

canvas.onTouchStart = (event) => {
  const touch = event.touches?.[0];
  if (!touch) return;
  dragging = true;
  lastX = touch.clientX;
  lastY = touch.clientY;
};
canvas.onTouchMove = (event) => {
  const touch = event.touches?.[0];
  if (!dragging || !touch) return;
  yaw -= (touch.clientX - lastX) * 0.008;
  pitch += (touch.clientY - lastY) * 0.006;
  lastX = touch.clientX;
  lastY = touch.clientY;
  updateCamera();
};
canvas.onTouchEnd = () => { dragging = false; };
canvas.onTouchCancel = () => { dragging = false; };

function frame() {
  requestAnimationFrame(frame);
  house.rotation.y += 0.002;
  renderer.render(scene, camera);
}
frame();

console.info('[game2-wechat-spike] Three.js', THREE.REVISION, 'renderer initialized');
