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
    public documentBounds: DfDocumentBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

   
}
