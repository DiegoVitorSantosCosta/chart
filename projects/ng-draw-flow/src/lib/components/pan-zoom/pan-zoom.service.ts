import {Injectable} from '@angular/core';
// ng-draw-flow.interfaces.ts (ou onde preferir)
export interface DfDocumentBounds {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}
import {type DfPanzoomModel} from './pan-zoom.interfaces';

@Injectable()
export class PanZoomService {
    public panzoomModel: DfPanzoomModel = {x: 0, y: 0, offsetX: 0, offsetY: 0, zoom: 1};
    public panzoomDisabled = false;

    public  documentBounds = {
        minX: 0, maxX: 0, minY: 0, maxY: 0
    }

    // Método para atualizar (chamar no SceneComponent)
    public updateBounds(nodes: any[]): void {
        if (nodes.length === 0) return;

        // Lógica rápida para achar extremos
        const minX = Math.min(...nodes.map(n => n.x));
        const maxX = Math.max(...nodes.map(n => n.x + (n.width || 150))); // largura estimada ou real
        const minY = Math.min(...nodes.map(n => n.y));
        const maxY = Math.max(...nodes.map(n => n.y + (n.height || 80))); // altura estimada ou real

        this.documentBounds = { minX, maxX, minY, maxY };
    }
}
