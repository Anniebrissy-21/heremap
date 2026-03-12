import { Component, ElementRef, ViewChild, Inject, PLATFORM_ID, AfterViewInit } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements AfterViewInit {
  title = 'my-app';

  @ViewChild('mapContainer') mapElement!: ElementRef;

  private H: any;
  private platform: any;
  private map: any;
  private ui: any;

  // Drawing state
  public markers: any[] = [];
  public points: { lat: number; lng: number }[] = [];
  private polyline?: any;
  private polygon?: any;
  private tempPolyline?: any;
  private lastPointerCoord?: { lat: number; lng: number };
  private firstMarker?: any;

  public isCompleted = false;

  private readonly SNAP_DISTANCE_PX = 24;

  // Original polygon style (we restore to this on mouse leave)
  private originalPolygonStyle = {
    fillColor: 'rgba(220, 20, 60, 0.30)',
    strokeColor: 'rgba(200, 0, 40, 1.0)',
    lineWidth: 4
  };

  // Highlight style (brighter / more visible on hover)
  private highlightPolygonStyle = {
    fillColor: 'rgba(220, 20, 60, 0.55)',   // higher opacity
    strokeColor: 'rgba(220, 20, 60, 1.0)',  // brighter border
    lineWidth: 6                            // thicker border
  };

  constructor(@Inject(PLATFORM_ID) private platformId: object) {}

  ngAfterViewInit() {
    if (!isPlatformBrowser(this.platformId)) return;

    const tryInitialize = () => {
      const H = (window as any).H;
      if (!H || !H.service || !H.Map || !H.mapevents || !H.ui) {
        setTimeout(tryInitialize, 80);
        return;
      }

      this.H = H;
      console.log('HERE Maps API ready');

      this.platform = new H.service.Platform({
        apikey: 'nZ58wXpurBXXeHwdb1NrmxOVXc2KsVZGaaatvUhEeOE'
      });

      const defaultLayers = this.platform.createDefaultLayers();

      this.map = new H.Map(
        this.mapElement.nativeElement,
        defaultLayers.vector.normal.map,
        {
          center: { lat: 8.5241, lng: 76.9366 },
          zoom: 13,
          pixelRatio: window.devicePixelRatio || 1
        }
      );

      const mapEvents = new H.mapevents.MapEvents(this.map);
      new H.mapevents.Behavior(mapEvents);

      this.ui = H.ui.UI.createDefault(this.map, defaultLayers);

      this.setupDrawingEvents();
      this.loadSavedPoints();
    };

    tryInitialize();
  }

  private setupDrawingEvents() {
    this.map.addEventListener('tap', (evt: any) => {
      if (this.isCompleted) return;

      const coord = this.map.screenToGeo(
        evt.currentPointer.viewportX,
        evt.currentPointer.viewportY
      );
      if (!coord) return;

      if (this.points.length >= 3 && this.isNearFirstPoint(evt)) {
        this.completePolygon();
        return;
      }

      this.addPoint(coord);
    });

    this.map.addEventListener('pointermove', (evt: any) => {
      if (this.isCompleted) return;

      const coord = this.map.screenToGeo(
        evt.currentPointer.viewportX,
        evt.currentPointer.viewportY
      );

      if (coord) {
        this.lastPointerCoord = { lat: coord.lat, lng: coord.lng };
        this.updateTempLine(coord);
      }

      const nearFirst = this.points.length >= 2 && this.isNearFirstPoint(evt);
      this.mapElement.nativeElement.style.cursor = nearFirst ? 'pointer' : 'crosshair';
    });

    this.map.addEventListener('pointerleave', () => {
      if (!this.isCompleted) {
        this.updateTempLine(undefined);
        this.mapElement.nativeElement.style.cursor = 'crosshair';
      }
    });
  }

  private isNearFirstPoint(evt: any): boolean {
    if (!this.firstMarker || this.points.length === 0) return false;

    const firstScreen = this.map.geoToScreen(this.points[0]);

    const dx = evt.currentPointer.viewportX - firstScreen.x;
    const dy = evt.currentPointer.viewportY - firstScreen.y;
    const distancePx = Math.sqrt(dx * dx + dy * dy);

    return distancePx <= this.SNAP_DISTANCE_PX;
  }

  private addPoint(coord: any) {
    const redIcon = new this.H.map.Icon(
      'https://maps.google.com/mapfiles/ms/icons/red-dot.png',
      { size: { w: 32, h: 32 }, anchor: { x: 16, y: 32 } }
    );

    const marker = new this.H.map.Marker(coord, { icon: redIcon });
    this.map.addObject(marker);
    this.markers.push(marker);

    if (this.points.length === 0) {
      this.firstMarker = marker;
    }

    this.points.push({ lat: coord.lat, lng: coord.lng });

    this.updateConnectingLine();
    this.updateTempLine(this.lastPointerCoord);

    // const bubble = new this.H.ui.InfoBubble(coord, {
    //   content: `Lat: ${coord.lat.toFixed(6)}<br>Lng: ${coord.lng.toFixed(6)}`
    // });
    // this.ui.addBubble(bubble);

    localStorage.setItem('userMarkedPoints', JSON.stringify(this.points));
  }

  private updateConnectingLine() {
    if (this.polyline) {
      this.map.removeObject(this.polyline);
      this.polyline = undefined;
    }

    if (this.points.length < 2) return;

    const lineString = new this.H.geo.LineString();
    this.points.forEach(p => lineString.pushLatLngAlt(p.lat, p.lng, 0));

    this.polyline = new this.H.map.Polyline(lineString, {
      style: { lineWidth: 4, strokeColor: 'rgba(220, 20, 60, 0.9)' }
    });

    this.map.addObject(this.polyline);
  }

  private updateTempLine(coord?: { lat: number; lng: number }) {
    if (this.isCompleted || !coord || this.points.length === 0) {
      if (this.tempPolyline) {
        this.map.removeObject(this.tempPolyline);
        this.tempPolyline = undefined;
      }
      return;
    }

    const last = this.points[this.points.length - 1];
    const lineString = new this.H.geo.LineString();
    lineString.pushLatLngAlt(last.lat, last.lng, 0);
    lineString.pushLatLngAlt(coord.lat, coord.lng, 0);

    if (this.tempPolyline) this.map.removeObject(this.tempPolyline);

    this.tempPolyline = new this.H.map.Polyline(lineString, {
      style: {
        lineWidth: 3,
        strokeColor: 'rgba(220, 20, 60, 0.65)',
        lineDash: [6, 4]
      },
      volatility: true
    });

    this.map.addObject(this.tempPolyline);
  }

  public completePolygon() {
    if (this.points.length < 3) {
      alert('Need at least 3 points to form a polygon');
      return;
    }

    this.isCompleted = true;

    if (this.tempPolyline) {
      this.map.removeObject(this.tempPolyline);
      this.tempPolyline = undefined;
    }
    this.lastPointerCoord = undefined;

    const lineString = new this.H.geo.LineString();
    this.points.forEach(p => lineString.pushLatLngAlt(p.lat, p.lng, 0));
    lineString.pushLatLngAlt(this.points[0].lat, this.points[0].lng, 0);

    this.polygon = new this.H.map.Polygon(lineString, {
      style: { ...this.originalPolygonStyle }
    });

    this.map.addObject(this.polygon);

    // ─── Add hover highlight ───────────────────────────────
    this.polygon.addEventListener('pointerenter', () => {
      if (this.polygon) {
        this.polygon.setStyle(this.highlightPolygonStyle);
        this.mapElement.nativeElement.style.cursor = 'pointer'; // optional UX
      }
    });

    this.polygon.addEventListener('pointerleave', () => {
      if (this.polygon) {
        this.polygon.setStyle(this.originalPolygonStyle);
        this.mapElement.nativeElement.style.cursor = 'default'; // or crosshair
      }
    });

    console.log('Polygon completed with hover highlight enabled');
  }

  public startNewPolygon() {
    this.clearMarks();
    this.isCompleted = false;
  }

  public clearMarks() {
    this.markers.forEach(m => this.map?.removeObject(m));
    this.markers = [];
    this.points = [];
    this.firstMarker = undefined;

    [this.polyline, this.polygon, this.tempPolyline].forEach(obj => {
      if (obj) this.map?.removeObject(obj);
    });

    this.polyline = this.polygon = this.tempPolyline = undefined;
    this.lastPointerCoord = undefined;
    this.isCompleted = false;

    localStorage.removeItem('userMarkedPoints');
    this.mapElement.nativeElement.style.cursor = 'crosshair';
  }

  private loadSavedPoints() {
    const saved = localStorage.getItem('userMarkedPoints');
    if (!saved) return;

    try {
      this.points = JSON.parse(saved);
      this.points.forEach((p, index) => {
        const coord = { lat: p.lat, lng: p.lng };
        const redIcon = new this.H.map.Icon(
          'https://maps.google.com/mapfiles/ms/icons/red-dot.png',
          { size: { w: 32, h: 32 }, anchor: { x: 16, y: 32 } }
        );
        const marker = new this.H.map.Marker(coord, { icon: redIcon });
        this.map.addObject(marker);
        this.markers.push(marker);

        if (index === 0) this.firstMarker = marker;
      });

      this.updateConnectingLine();

      // If there were enough points saved → we can re-create the polygon + hover
      if (this.points.length >= 3) {
        this.isCompleted = true;
        this.recreatePolygonWithHover();
      }
    } catch (e) {
      console.warn('Invalid saved points data', e);
    }
  }

  // Helper: recreate polygon when loading saved points (with hover events)
  private recreatePolygonWithHover() {
    const lineString = new this.H.geo.LineString();
    this.points.forEach(p => lineString.pushLatLngAlt(p.lat, p.lng, 0));
    lineString.pushLatLngAlt(this.points[0].lat, this.points[0].lng, 0);

    this.polygon = new this.H.map.Polygon(lineString, {
      style: { ...this.originalPolygonStyle }
    });

    this.map.addObject(this.polygon);

    // Re-attach hover events
    this.polygon.addEventListener('pointerenter', () => {
      if (this.polygon) {
        this.polygon.setStyle(this.highlightPolygonStyle);
      }
    });

    this.polygon.addEventListener('pointerleave', () => {
      if (this.polygon) {
        this.polygon.setStyle(this.originalPolygonStyle);
      }
    });
  }
}