// This module MUST be imported before any Mars3D or Cesium imports
// It configures the Cesium base URL and other global settings

// Set CESIUM_BASE_URL globally before any Cesium/Mars3D imports
window.CESIUM_BASE_URL = 'https://unpkg.com/mars3d-cesium@1.125.0/Build/Cesium/';

// Import Cesium first and expose it globally for Mars3D
import * as Cesium from 'mars3d-cesium';
window.Cesium = Cesium;

// Also set on Cesium object
if (Cesium) {
    Cesium.CESIUM_BASE_URL = window.CESIUM_BASE_URL;
    
    // Configure build module URL
    if (Cesium.buildModuleUrl && typeof Cesium.buildModuleUrl.setBaseUrl === 'function') {
        Cesium.buildModuleUrl.setBaseUrl(window.CESIUM_BASE_URL);
    }
}

// Export for module systems
export const CESIUM_BASE_URL = window.CESIUM_BASE_URL;

// Set Ion token if available
export const ION_ACCESS_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJiOWJlMGVkOC0yZGZiLTQ2N2ItODllYi0xMDk5Nzc3ZGRjZWEiLCJpZCI6MzUxNzYyLCJpYXQiOjE3NjA3OTIzOTV9.GV_YsC9AFpWRv6RmDUa_nDOAlaH7-adQzRyFgveDaVE";
window.CESIUM_ION_TOKEN = ION_ACCESS_TOKEN;

// Set Ion token on Cesium
if (Cesium && Cesium.Ion) {
    Cesium.Ion.defaultAccessToken = ION_ACCESS_TOKEN;
}

console.log('Cesium initialization: CESIUM_BASE_URL set to', window.CESIUM_BASE_URL);
console.log('Cesium available globally:', !!window.Cesium);

// Export Cesium for other modules
export { Cesium };
