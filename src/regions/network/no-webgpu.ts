// Stands in for three/webgpu (vite.config.ts). three-render-objects always imports it, and uses it only with useWebGPU,
// which Memoria never sets. Without this the Network graph would load a second renderer.
export class WebGPURenderer {}
