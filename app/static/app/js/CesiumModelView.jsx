import React from "react";
import PropTypes from 'prop-types';

const ION_ACCESS_TOKEN =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJiOWJlMGVkOC0yZGZiLTQ2N2ItODllYi0xMDk5Nzc3ZGRjZWEiLCJpZCI6MzUxNzYyLCJpYXQiOjE3NjA3OTIzOTV9.GV_YsC9AFpWRv6RmDUa_nDOAlaH7-adQzRyFgveDaVE";

export default class CesiumModelView extends React.Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        taskId: PropTypes.string,
        modelIonAssetId: PropTypes.number,
        autoload: PropTypes.shape({
            model: PropTypes.bool
        })
    };

    static defaultProps = {
        autoload: {model: true}
    };

    constructor(props) {
        super(props);

        this.containerRef = React.createRef();
        this.viewerRef = null;
        this.modelRef = null;

        this.state = {
            cesiumLoading: !window.Cesium,
            translationX: 0,
            translationY: 0,
            translationZ: 0,
            rotationX: 0,  // No initial correction needed - handled on backend
            rotationY: 0,
            rotationZ: 0,
            showTuning: false
        };
    }


    componentDidMount() {
        if (!window.Cesium) {
            this.loadCesium();
        } else {
            this.initViewer();
        }
        document.addEventListener('keydown', this.handleKeyPress);
    }

    requestRender = () => {
        if (this.viewerRef && !this.viewerRef.isDestroyed()) {
            this.viewerRef.scene.requestRender();
        }
    }

    loadCesium() {
        if (window.cesiumLoading) {
            const checkInterval = setInterval(() => {
                if (window.Cesium) {
                    clearInterval(checkInterval);
                    this.initViewer();
                }
            }, 100);
            return;
        }

        window.cesiumLoading = true;

        // Fix Canvas2D warning globally before loading Cesium
        if (!window.canvasOptimized) {
            const originalGetContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (contextType, options) {
                if (contextType === '2d') {
                    options = options || {};
                    options.willReadFrequently = true;
                }
                return originalGetContext.call(this, contextType, options);
            };
            window.canvasOptimized = true;
        }

        const script = document.createElement('script');
        script.async = true;
        script.defer = true;
        script.src = 'https://cesium.com/downloads/cesiumjs/releases/1.95/Build/Cesium/Cesium.js';

        script.onload = () => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'https://cesium.com/downloads/cesiumjs/releases/1.95/Build/Cesium/Widgets/widgets.css';
            document.head.appendChild(link);

            window.cesiumLoading = false;
            this.setState({cesiumLoading: false});

            requestAnimationFrame(() => {
                this.initViewer();
            });
        };
        script.onerror = () => {
            console.error("Failed to load Cesium from CDN");
            window.cesiumLoading = false;
            this.setState({cesiumLoading: false});
        };
        document.head.appendChild(script);
    }

    initViewer() {
        const Cesium = window.Cesium;
        const container = this.containerRef.current;
        if (!Cesium || !container) return;

        // Ensure container has dimensions
        const rect = container.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            setTimeout(() => this.initViewer(), 100);
            return;
        }

        Cesium.Ion.defaultAccessToken = ION_ACCESS_TOKEN;

        // Minimal viewer
        this.viewerRef = new Cesium.Viewer(container, {
            animation: false,
            timeline: false,
            sceneModePicker: false,
            baseLayerPicker: false,
            contextOptions: {
                webgl: {
                    alpha: false,
                    depth: true,
                    stencil: false,
                    antialias: true,
                    premultipliedAlpha: true,
                    preserveDrawingBuffer: false,
                    failIfMajorPerformanceCaveat: false
                }
            }
        });

        this.viewerRef.scene.skyAtmosphere.show = true;

        // Load model after a short delay to ensure viewer is ready
        setTimeout(() => this.loadModel(), 100);
    }

    async loadModel() {
        const {projectId, taskId} = this.props;
        if (!projectId || !taskId) return;

        const Cesium = window.Cesium;
        const viewer = this.viewerRef;

        try {
            const url = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`;
            let tileset;
            if (Cesium.Cesium3DTileset.fromUrl) {
                // New API (Cesium 1.87+)
                tileset = await Cesium.Cesium3DTileset.fromUrl(url);
            } else {
                // Old API
                tileset = new Cesium.Cesium3DTileset({url: url});
            }
            viewer.scene.primitives.add(tileset);
            if (tileset.readyPromise) {
                await tileset.readyPromise;
            }
            tileset.maximumScreenSpaceError = 2;
            this.modelRef = tileset;
            if (this.state.translationX !== 0 || this.state.translationY !== 0 || this.state.translationZ !== 0 ||
                this.state.rotationX !== 0 || this.state.rotationY !== 0 || this.state.rotationZ !== 0) {
                this.applyCoordinateCorrection(tileset);
            }
            await viewer.zoomTo(tileset);
        } catch (e) {
            console.warn("3D tiles not available for this task");
        }
    }


    componentWillUnmount() {
        if (this.viewerRef && !this.viewerRef.isDestroyed()) {
            this.viewerRef.destroy();
        }
        document.removeEventListener('keydown', this.handleKeyPress);
    }


    applyCoordinateCorrection = (tileset) => {
        const {Cesium} = window;
        const {correctOrientation, translationX, translationY, translationZ, rotationX, rotationY, rotationZ} = this.state;

        if (!tileset || !Cesium) return;

        // Store the original matrix and center if not already stored
        if (!tileset._originalModelMatrix) {
            tileset._originalModelMatrix = tileset.modelMatrix ? tileset.modelMatrix.clone() : Cesium.Matrix4.IDENTITY.clone();
            // Also store the original center for consistent reference
            if (tileset.boundingSphere) {
                tileset._originalCenter = tileset.boundingSphere.center.clone();
            }
        }

        try {
            const applyTransform = () => {
                // Use the stored original center for consistency
                const center = tileset._originalCenter || tileset.boundingSphere?.center;
                if (!center) {
                    console.log("No center position available for tileset");
                    return;
                }

                // Create the local East-North-Up coordinate frame at the tileset's original location
                const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(center);
                const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

                // Always start fresh from the original matrix
                let finalMatrix = tileset._originalModelMatrix.clone();

                // Apply rotations if enabled
                if (correctOrientation) {
                    // Apply all three rotations: X (pitch), Y (roll), Z (yaw)
                    const rotX = Cesium.Matrix3.fromRotationX(Cesium.Math.toRadians(rotationX));
                    const rotY = Cesium.Matrix3.fromRotationY(Cesium.Math.toRadians(rotationY));
                    const rotZ = Cesium.Matrix3.fromRotationZ(Cesium.Math.toRadians(rotationZ));

                    // Combine rotations: Z * Y * X (apply X first, then Y, then Z)
                    const temp = new Cesium.Matrix3();
                    const combinedRotation = new Cesium.Matrix3();
                    Cesium.Matrix3.multiply(rotY, rotX, temp);
                    Cesium.Matrix3.multiply(rotZ, temp, combinedRotation);

                    // Create rotation matrix
                    const localRotation = Cesium.Matrix4.fromRotationTranslation(
                        combinedRotation,
                        Cesium.Cartesian3.ZERO
                    );

                    // Apply rotation in local coordinates
                    const rotationTransform = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(enuToFixed, localRotation, rotationTransform);
                    Cesium.Matrix4.multiply(rotationTransform, fixedToEnu, rotationTransform);

                    // Apply rotation to the matrix
                    const tempMatrix = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(rotationTransform, finalMatrix, tempMatrix);
                    finalMatrix = tempMatrix;
                }

                // Apply translation adjustments
                if (translationX !== 0 || translationY !== 0 || translationZ !== 0) {
                    // Create translation vector in ENU coordinates
                    const translationENU = new Cesium.Cartesian3(translationX, translationY, translationZ);

                    // Transform the translation vector to ECEF
                    const translationECEF = new Cesium.Cartesian3();
                    Cesium.Matrix4.multiplyByPointAsVector(enuToFixed, translationENU, translationECEF);

                    // Create translation matrix
                    const translationMatrix = Cesium.Matrix4.fromTranslation(translationECEF);

                    // Apply translation to the matrix
                    const tempMatrix = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(translationMatrix, finalMatrix, tempMatrix);
                    finalMatrix = tempMatrix;
                }

                // Set the final corrected matrix
                tileset.modelMatrix = finalMatrix;

                console.log(`Applied: Translation(E=${translationX}m, N=${translationY}m, U=${translationZ}m), Rotation(X=${rotationX}°, Y=${rotationY}°, Z=${rotationZ}°)`);

                // Request a render to show the changes
                if (this.viewerRef) {
                    this.requestRender();
                }
            };

            // Apply transform immediately if ready, otherwise wait
            if (tileset.ready || tileset._originalCenter) {
                applyTransform();
            } else if (tileset.readyPromise) {
                tileset.readyPromise.then(applyTransform);
            } else {
                // Try again after a delay if not ready
                setTimeout(applyTransform, 100);
            }
        } catch (e) {
            console.warn("Could not apply coordinate correction to tileset:", e);
        }
    };


    handleKeyPress = (event) => {
        // Toggle tuning panel with 'T' key
        if (event.key === 't' || event.key === 'T') {
            event.preventDefault();
            this.setState({showTuning: !this.state.showTuning});
            return;
        }

        const {showTuning} = this.state;

        // Only handle other keys when tuning mode is active
        if (!showTuning || !this.modelRef) return;

        let {translationX, translationY, translationZ, rotationX, rotationY, rotationZ} = this.state;
        const translationStep = event.shiftKey ? 10 : 1; // Hold shift for larger steps (10m vs 1m)
        const rotationStep = event.shiftKey ? 5 : 1; // Hold shift for larger rotation steps (5° vs 1°)
        let changed = false;

        switch (event.key) {
            // TRANSLATION CONTROLS
            // North-South movement (Y in ENU)
            case 'ArrowUp':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationY += translationStep;
                    changed = true;
                }
                break;
            case 'ArrowDown':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationY -= translationStep;
                    changed = true;
                }
                break;

            // East-West movement (X in ENU)
            case 'ArrowLeft':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationX -= translationStep;
                    changed = true;
                }
                break;
            case 'ArrowRight':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationX += translationStep;
                    changed = true;
                }
                break;

            // Up-Down movement (Z in ENU)
            case 'PageUp':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationZ += translationStep;
                    changed = true;
                }
                break;
            case 'PageDown':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationZ -= translationStep;
                    changed = true;
                }
                break;

            // ROTATION CONTROLS (with Ctrl key)
            // Pitch rotation (X axis) - tilt forward/backward
            case 'ArrowUp':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationX += rotationStep;
                    changed = true;
                }
                break;
            case 'ArrowDown':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationX -= rotationStep;
                    changed = true;
                }
                break;

            // Yaw/Heading rotation (Z axis) - rotate left/right
            case 'ArrowLeft':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationZ -= rotationStep;
                    changed = true;
                }
                break;
            case 'ArrowRight':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationZ += rotationStep;
                    changed = true;
                }
                break;

            // Roll rotation (Y axis) - tilt sideways
            case 'PageUp':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationY += rotationStep;
                    changed = true;
                }
                break;
            case 'PageDown':
                if (event.ctrlKey) {
                    event.preventDefault();
                    rotationY -= rotationStep;
                    changed = true;
                }
                break;

            // Reset position only
            case 'r':
                if (!event.shiftKey) {
                    event.preventDefault();
                    translationX = 0;
                    translationY = 0;
                    translationZ = 0;
                    changed = true;
                }
                break;

            // Reset rotation only
            case 'R':
                if (event.shiftKey) {
                    event.preventDefault();
                    rotationX = 0;
                    rotationY = 0;
                    rotationZ = 0;
                    changed = true;
                }
                break;

            // Reset everything
            case 'Home':
                event.preventDefault();
                translationX = 0;
                translationY = 0;
                translationZ = 0;
                rotationX = 0;
                rotationY = 0;
                rotationZ = 0;
                changed = true;
                break;
        }

        if (changed) {
            this.setState({
                translationX, translationY, translationZ,
                rotationX, rotationY, rotationZ
            }, () => {
                this.applyCoordinateCorrection(this.modelRef);
            });
        }
    };


    render() {
        const {cesiumLoading, showTuning, translationX, translationY, translationZ, rotationX, rotationY, rotationZ} = this.state;

        if (cesiumLoading) {
            return (
                <div style={{
                    position: "relative",
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#1a1a1a",
                    color: "#fff"
                }}>
                    Loading Cesium...
                </div>
            );
        }

        return (
            <div style={{position: "relative", width: "100%", height: "100%"}}>
                <div ref={this.containerRef} style={{position: "absolute", inset: 0}}/>

                {showTuning && (
                    <div style={{
                        position: "absolute",
                        right: 16,
                        top: 16,
                        padding: 12,
                        width: 200,
                        background: "rgba(20,20,20,0.9)",
                        color: "#fff",
                        borderRadius: 8,
                        fontSize: 12
                    }}>
                        <div style={{marginBottom: 8, fontWeight: 600}}>Tuning</div>
                        <div>X: {translationX.toFixed(1)}m</div>
                        <div>Y: {translationY.toFixed(1)}m</div>
                        <div>Z: {translationZ.toFixed(1)}m</div>
                        <div>Pitch: {rotationX.toFixed(1)}°</div>
                        <div>Roll: {rotationY.toFixed(1)}°</div>
                        <div>Yaw: {rotationZ.toFixed(1)}°</div>
                    </div>
                )}

                <button
                    onClick={() => this.setState({showTuning: !showTuning})}
                    style={{
                        position: "absolute",
                        right: 16,
                        bottom: 16,
                        padding: "8px 12px",
                        background: "rgba(20,20,20,0.8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 12
                    }}
                >
                    Toggle Tuning (T)
                </button>
            </div>
        );
    }
}
