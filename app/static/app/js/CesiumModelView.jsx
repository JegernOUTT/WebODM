import React from "react";
import PropTypes from 'prop-types';

/**
 * Props (all optional except the token which is inlined below):
 * - projectId: string|number
 * - taskId: string
 * - modelIonAssetId?: number     // if set, loads model from ion (ignores local)
 * - pointIonAssetId?: number     // if set, loads point cloud from ion (ignores local)
 * - autoload?: { model?: boolean, pointcloud?: boolean }
 *
 * Local endpoints used when no ion asset IDs are supplied:
 *   /api/projects/{projectId}/tasks/{taskId}/3d_tiles/model/tileset.json
 *   /api/projects/{projectId}/tasks/{taskId}/3d_tiles/pointcloud/tileset.json
 */

const ION_ACCESS_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJiOWJlMGVkOC0yZGZiLTQ2N2ItODllYi0xMDk5Nzc3ZGRjZWEiLCJpZCI6MzUxNzYyLCJpYXQiOjE3NjA3OTIzOTV9.GV_YsC9AFpWRv6RmDUa_nDOAlaH7-adQzRyFgveDaVE";

const IMAGERY_STYLES = {
  Aerial: 'AERIAL',
  "Aerial + Labels": 'AERIAL_WITH_LABELS',
  Road: 'ROAD',
  Satellite: 'AERIAL'
};

export default class CesiumModelView extends React.Component {
  static propTypes = {
    projectId: PropTypes.string,
    taskId: PropTypes.string,
    modelIonAssetId: PropTypes.number,
    pointIonAssetId: PropTypes.number,
    autoload: PropTypes.shape({
      model: PropTypes.bool,
      pointcloud: PropTypes.bool
    })
  };

  static defaultProps = {
    autoload: { model: true, pointcloud: false }
  };

  constructor(props) {
    super(props);
    
    this.containerRef = React.createRef();
    this.viewerRef = null;
    this.imageryLayerRef = null;
    this.roRef = null;
    this.modelRef = null;
    this.pointRef = null;
    
    this.state = {
      showModel: !!props.autoload.model,
      showPoint: !!props.autoload.pointcloud,
      showImagery: true,
      useTerrain: false,  // Default to false to avoid depth issues
      lighting: true,
      depthTest: false,   // Add depth test toggle
      styleName: "Aerial",
      cesiumLoading: !window.Cesium
    };
  }

  // -----------------------
  // Cesium init / teardown
  // -----------------------
  componentDidMount() {
    // Load Cesium if not already loaded
    if (!window.Cesium) {
      this.loadCesium();
    } else {
      this.initViewer();
    }
  }

  loadCesium() {
    // Check if Cesium script is already being loaded
    if (window.cesiumLoading) {
      // Wait for it to finish loading
      const checkInterval = setInterval(() => {
        if (window.Cesium) {
          clearInterval(checkInterval);
          this.initViewer();
        }
      }, 100);
      return;
    }

    window.cesiumLoading = true;

    // Load Cesium from CDN
    const script = document.createElement('script');
    script.src = 'https://cesium.com/downloads/cesiumjs/releases/1.95/Build/Cesium/Cesium.js';
    script.onload = () => {
      // Load Cesium CSS
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cesium.com/downloads/cesiumjs/releases/1.95/Build/Cesium/Widgets/widgets.css';
      document.head.appendChild(link);

      window.cesiumLoading = false;
      this.setState({ cesiumLoading: false });
      this.initViewer();
    };
    script.onerror = () => {
      console.error("Failed to load Cesium from CDN");
      window.cesiumLoading = false;
      this.setState({ cesiumLoading: false });
    };
    document.head.appendChild(script);
  }

  initViewer() {
    const Cesium = window.Cesium;
    if (!Cesium) {
      console.error("Cesium not available after loading attempt");
      return;
    }
    
    Cesium.Ion.defaultAccessToken = ION_ACCESS_TOKEN;

    // Create viewer
    this.viewerRef = new Cesium.Viewer(this.containerRef.current, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: true,
      navigationHelpButton: false,
      fullscreenButton: false,
      selectionIndicator: false,
      infoBox: false,
      requestRenderMode: true, // render on demand
    });

    const viewer = this.viewerRef;

    // Imagery & terrain (ion)
    this.initializeCesium();
  }

  async initializeCesium() {
    const Cesium = window.Cesium;
    const viewer = this.viewerRef;
    const { styleName, useTerrain, lighting, showModel, showPoint } = this.state;

    // Use older Cesium API for compatibility
    try {
      // Remove default imagery
      viewer.imageryLayers.removeAll();
      
      // Add Bing Maps imagery (or use Ion if available)
      if (Cesium.IonImageryProvider) {
        // Try Ion first
        const imagery = new Cesium.IonImageryProvider({ assetId: 2 }); // Bing Maps
        this.imageryLayerRef = viewer.imageryLayers.addImageryProvider(imagery);
      } else {
        // Fallback to Bing Maps directly
        const imagery = new Cesium.BingMapsImageryProvider({
          url: 'https://dev.virtualearth.net',
          key: 'Bing Maps Key', // You'll need a real key for production
          mapStyle: Cesium.BingMapsStyle.AERIAL_WITH_LABELS
        });
        this.imageryLayerRef = viewer.imageryLayers.addImageryProvider(imagery);
      }
    } catch (e) {
      console.warn("Could not load imagery provider:", e);
      // Use default imagery
    }

    // Set terrain provider
    if (useTerrain) {
      try {
        if (Cesium.createWorldTerrain) {
          viewer.terrainProvider = Cesium.createWorldTerrain();
        } else if (Cesium.CesiumTerrainProvider) {
          viewer.terrainProvider = new Cesium.CesiumTerrainProvider({
            url: Cesium.IonResource.fromAssetId(1) // Cesium World Terrain
          });
        }
      } catch (e) {
        console.warn("Could not load terrain:", e);
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
      }
    } else {
      viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    }

    viewer.scene.globe.enableLighting = lighting;
    viewer.shadows = lighting;
    
    // Disable depth testing by default to prevent point clouds from being hidden
    viewer.scene.globe.depthTestAgainstTerrain = false;

    // ResizeObserver to avoid zero-size framebuffer warnings
    this.roRef = new ResizeObserver(() => {
      if (!viewer.isDestroyed()) {
        viewer.resize();
        viewer.scene.requestRender();
      }
    });
    this.roRef.observe(this.containerRef.current);

    // Check what tiles are available
    this.checkAvailableTiles();
  }
  
  async checkAvailableTiles() {
    const { projectId, taskId } = this.props;
    const { showModel, showPoint } = this.state;
    
    if (!projectId || !taskId) {
      console.warn("No projectId or taskId provided");
      return;
    }
    
    try {
      const statusUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/status`;
      const response = await fetch(statusUrl);
      const status = await response.json();
      
      console.log("3D Tiles availability:", status);
      
      // Update state based on what's actually available
      if (!status.model && showModel) {
        this.setState({ showModel: false });
      }
      if (!status.pointcloud && showPoint) {
        this.setState({ showPoint: false });
      }
      
      // Load what's available and requested
      if (status.model && showModel) {
        this.loadOrShowModel(true);
      }
      if (status.pointcloud && showPoint) {
        this.loadOrShowPoint(true);
      }
      
      // If nothing was requested but point cloud is available, show it
      if (!showModel && !showPoint && status.pointcloud) {
        this.setState({ showPoint: true });
        this.loadOrShowPoint(true);
      }
    } catch (e) {
      console.warn("Could not check tiles availability:", e);
      // Try to load anyway
      if (showModel) this.loadOrShowModel(true);
      if (showPoint) this.loadOrShowPoint(true);
    }
  }

  componentWillUnmount() {
    try {
      if (this.roRef) this.roRef.disconnect();
    } catch {}
    if (this.viewerRef && typeof this.viewerRef.isDestroyed === 'function' && !this.viewerRef.isDestroyed()) {
      this.viewerRef.destroy();
    }
    this.viewerRef = null;
  }

  // -----------------------
  // Helpers (loading tiles)
  // -----------------------
  zoomTo = async (target) => {
    const viewer = this.viewerRef;
    if (!viewer || !target) return;
    try {
      await viewer.zoomTo(target);
    } catch {
      // fallback if bounding volume is odd
      viewer.scene.camera.flyHome(1.0);
    } finally {
      viewer.scene.requestRender();
    }
  };

  addTilesFromUrl = async (url) => {
    const { Cesium } = window;
    const viewer = this.viewerRef;
    
    let tileset;
    // Check if newer API is available
    if (Cesium.Cesium3DTileset.fromUrl) {
      tileset = await Cesium.Cesium3DTileset.fromUrl(url, {
        dynamicScreenSpaceError: true,
        foveatedScreenSpaceError: true,
      });
    } else {
      // Use older constructor API
      tileset = new Cesium.Cesium3DTileset({
        url: url,
        dynamicScreenSpaceError: true
      });
    }
    
    viewer.scene.primitives.add(tileset);
    
    // Wait for tileset to be ready
    if (tileset.readyPromise) {
      await tileset.readyPromise;
    }
    
    // Disable depth test against terrain for point clouds
    // This prevents the point cloud from being hidden under terrain
    if (url.includes('pointcloud')) {
      tileset.pointCloudShading = {
        attenuation: true,
        geometricErrorScale: 1.0,
        maximumAttenuation: 2.0,
        baseResolution: 0.05,
        eyeDomeLighting: true,
        eyeDomeLightingStrength: 1.0,
        eyeDomeLightingRadius: 1.0
      };
      
      // Disable depth testing against globe
      if (viewer.scene.globe) {
        viewer.scene.globe.depthTestAgainstTerrain = false;
      }
    }
    
    return tileset;
  };

  addTilesFromIon = async (assetId) => {
    const { Cesium } = window;
    const res = await Cesium.IonResource.fromAssetId(assetId);
    return this.addTilesFromUrl(res);
  };

  loadOrShowModel = async (visible) => {
    const viewer = this.viewerRef;
    const { projectId, taskId, modelIonAssetId } = this.props;
    if (!viewer) return;
    if (!this.modelRef) {
      // First check if model tiles exist
      if (!modelIonAssetId) {
        try {
          const statusUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/status`;
          const response = await fetch(statusUrl);
          const status = await response.json();
          
          if (!status.model) {
            console.log("No model tiles available for this task");
            this.setState({ showModel: false });
            return;
          }
        } catch (e) {
          console.warn("Could not check model tiles status:", e);
        }
      }
      
      try {
        const tileset = modelIonAssetId
          ? await this.addTilesFromIon(modelIonAssetId)
          : await this.addTilesFromUrl(
              `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`
            );
        this.modelRef = tileset;
      } catch (e) {
        console.warn("Model tiles not available:", e.message || e);
        this.setState({ showModel: false });
        return;
      }
    }
    this.modelRef.show = !!visible;
    if (visible) await this.zoomTo(this.modelRef);
  };

  loadOrShowPoint = async (visible) => {
    const viewer = this.viewerRef;
    const { projectId, taskId, pointIonAssetId } = this.props;
    if (!viewer) return;
    if (!this.pointRef) {
      // First check if point cloud tiles exist
      if (!pointIonAssetId) {
        try {
          const statusUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/status`;
          const response = await fetch(statusUrl);
          const status = await response.json();
          
          if (!status.pointcloud) {
            console.log("No point cloud tiles available for this task");
            this.setState({ showPoint: false });
            return;
          }
        } catch (e) {
          console.warn("Could not check point cloud tiles status:", e);
        }
      }
      
      try {
        const tileset = pointIonAssetId
          ? await this.addTilesFromIon(pointIonAssetId)
          : await this.addTilesFromUrl(
              `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/pointcloud/tileset.json`
            );
        this.pointRef = tileset;
      } catch (e) {
        console.warn("Point cloud tiles not available:", e.message || e);
        this.setState({ showPoint: false });
        return;
      }
    }
    this.pointRef.show = !!visible;
    if (visible) await this.zoomTo(this.pointRef);
  };

  // -----------------------
  // React to toggle changes
  // -----------------------
  componentDidUpdate(prevProps, prevState) {
    const { showModel, showPoint, styleName, showImagery, useTerrain, lighting, depthTest } = this.state;
    const viewer = this.viewerRef;
    
    if (!viewer) return;

    // Handle model visibility change
    if (prevState.showModel !== showModel) {
      if (showModel) {
        this.loadOrShowModel(true);
      } else if (this.modelRef) {
        this.modelRef.show = false;
        viewer.scene.requestRender();
      }
    }

    // Handle point cloud visibility change
    if (prevState.showPoint !== showPoint) {
      if (showPoint) {
        this.loadOrShowPoint(true);
      } else if (this.pointRef) {
        this.pointRef.show = false;
        viewer.scene.requestRender();
      }
    }

    // Handle style change
    if (prevState.styleName !== styleName) {
      this.updateImageryStyle();
    }

    // Handle imagery visibility change
    if (prevState.showImagery !== showImagery && this.imageryLayerRef) {
      this.imageryLayerRef.show = showImagery;
      viewer.scene.requestRender();
    }

    // Handle terrain change
    if (prevState.useTerrain !== useTerrain) {
      this.updateTerrain();
    }

    // Handle lighting change
    if (prevState.lighting !== lighting) {
      viewer.scene.globe.enableLighting = lighting;
      viewer.shadows = lighting;
      viewer.scene.requestRender();
    }
    
    // Handle depth test change
    if (prevState.depthTest !== depthTest && viewer.scene.globe) {
      viewer.scene.globe.depthTestAgainstTerrain = depthTest;
      viewer.scene.requestRender();
    }
  }

  async updateImageryStyle() {
    const viewer = this.viewerRef;
    const { styleName, showImagery } = this.state;
    if (!viewer) return;
    
    const { Cesium } = window;
    
    try {
      viewer.imageryLayers.removeAll();
      
      // Simple imagery provider selection
      let imagery;
      if (styleName === 'Road' || styleName === 'ROAD') {
        // Use OpenStreetMap for road view
        imagery = new Cesium.OpenStreetMapImageryProvider({
          url: 'https://a.tile.openstreetmap.org/'
        });
      } else {
        // Use Ion or Bing for aerial views
        if (Cesium.IonImageryProvider) {
          imagery = new Cesium.IonImageryProvider({ assetId: 2 });
        } else {
          imagery = new Cesium.BingMapsImageryProvider({
            url: 'https://dev.virtualearth.net',
            mapStyle: styleName.includes('Labels') ? 
              Cesium.BingMapsStyle.AERIAL_WITH_LABELS : 
              Cesium.BingMapsStyle.AERIAL
          });
        }
      }
      
      this.imageryLayerRef = viewer.imageryLayers.addImageryProvider(imagery);
      this.imageryLayerRef.show = showImagery;
      viewer.scene.requestRender();
    } catch (e) {
      console.warn("Could not update imagery style:", e);
    }
  }

  async updateTerrain() {
    const viewer = this.viewerRef;
    const { useTerrain } = this.state;
    if (!viewer) return;
    
    const { Cesium } = window;
    
    if (useTerrain) {
      try {
        if (Cesium.createWorldTerrain) {
          viewer.terrainProvider = Cesium.createWorldTerrain();
        } else if (Cesium.CesiumTerrainProvider) {
          viewer.terrainProvider = new Cesium.CesiumTerrainProvider({
            url: Cesium.IonResource.fromAssetId(1)
          });
        }
      } catch (e) {
        console.warn("Could not load terrain:", e);
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
      }
    } else {
      viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    }
    
    viewer.scene.requestRender();
  }

  // -----------------------
  // UI
  // -----------------------
  resetView = async () => {
    if (this.modelRef?.show) return this.zoomTo(this.modelRef);
    if (this.pointRef?.show) return this.zoomTo(this.pointRef);
    this.viewerRef?.scene.camera.flyHome(1.0);
  };

  render() {
    const { showModel, showPoint, showImagery, useTerrain, lighting, depthTest, styleName, cesiumLoading } = this.state;
    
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
          <div style={{ textAlign: "center" }}>
            <div style={{ marginBottom: 10 }}>Loading Cesium 3D Viewer...</div>
            <div style={{ fontSize: 12, opacity: 0.7 }}>This may take a moment on first load</div>
          </div>
        </div>
      );
    }
    
    return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={this.containerRef} style={{ position: "absolute", inset: 0 }} />
      <div
        style={{
          position: "absolute",
          right: 16,
          top: 16,
          padding: 12,
          width: 260,
          background: "rgba(20,20,20,0.75)",
          color: "#fff",
          borderRadius: 10,
          fontSize: 13,
          lineHeight: 1.35,
          backdropFilter: "blur(6px)",
        }}
      >
        <div style={{ marginBottom: 8, fontWeight: 600 }}>Display Options</div>

        <button
          onClick={this.resetView}
          style={{
            width: "100%",
            padding: "8px 10px",
            marginBottom: 10,
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,0.2)",
            background: "rgba(255,255,255,0.06)",
            color: "#fff",
            cursor: "pointer",
          }}
        >
          Reset View
        </button>

        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={showModel} onChange={(e) => this.setState({ showModel: e.target.checked })} />
          3D Model
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={showPoint} onChange={(e) => this.setState({ showPoint: e.target.checked })} />
          Point Cloud
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={useTerrain} onChange={(e) => this.setState({ useTerrain: e.target.checked })} />
          Terrain (ion)
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={showImagery} onChange={(e) => this.setState({ showImagery: e.target.checked })} />
          Satellite Imagery (ion)
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <input type="checkbox" checked={lighting} onChange={(e) => this.setState({ lighting: e.target.checked })} />
          Lighting & Shadows
        </label>
        
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
          <input type="checkbox" checked={depthTest} onChange={(e) => this.setState({ depthTest: e.target.checked })} />
          Depth Test (may hide point cloud)
        </label>

        <div style={{ marginTop: 8 }}>
          <div style={{ marginBottom: 4, opacity: 0.9 }}>Map Style</div>
          <select
            value={styleName}
            onChange={(e) => this.setState({ styleName: e.target.value })}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,0.25)",
              background: "rgba(255,255,255,0.06)",
              color: "#fff",
              cursor: "pointer",
            }}
          >
            {Object.keys(IMAGERY_STYLES).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
    );
  }
}
