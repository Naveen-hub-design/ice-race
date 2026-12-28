varying vec3 vWorldDirection;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldDirection = position;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
