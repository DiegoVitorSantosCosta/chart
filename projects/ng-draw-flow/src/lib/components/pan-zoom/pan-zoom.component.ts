import {AsyncPipe, NgIf} from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    EventEmitter,
    inject,
    Output,
} from '@angular/core';
import {ResizeObserverService} from '@ng-web-apis/resize-observer';
import {
    animationFrameScheduler,
    BehaviorSubject,
    combineLatest,
    fromEvent,
    map,
    merge,
    type Observable,
    startWith,
    Subject,
    take,
    tap,
    throttleTime,
    timer,
} from 'rxjs';

import {DF_FALSE_HANDLER, INITIAL_COORDINATES} from '../../consts';
import {
    type DfDragDrop,
    DfDragDropStage,
    DragDropDirective,
} from '../../directives/drag-drop';
import {DfResizeObserver} from '../../directives/resize-observer';
import {dfClamp, dfPx} from '../../helpers';
import {type DfPoint} from '../../ng-draw-flow.interfaces';
import {DRAW_FLOW_ROOT_ELEMENT} from '../../ng-draw-flow.token';
import {DF_PAN_ZOOM_INITIAL_SCALE} from './pan-zoom.const';
import {DF_PAN_ZOOM_OPTIONS, type DfPanZoomOptions} from './pan-zoom.options';
import {PanZoomService} from './pan-zoom.service';
import {ZoomDirective} from './zoom';
import {type DfZoom} from './zoom/zoom.interfaces';

@Component({
    standalone: true,
    selector: 'df-pan-zoom',
    imports: [AsyncPipe, DfResizeObserver, DragDropDirective, NgIf, ZoomDirective],
    templateUrl: './pan-zoom.component.html',
    styleUrls: ['./pan-zoom.component.less'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanZoomComponent {
    private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly panZoomService = inject(PanZoomService);
    private readonly drawFlowRootElement = inject<HTMLElement>(DRAW_FLOW_ROOT_ELEMENT);
    private readonly panZoomOptions: DfPanZoomOptions =
        inject<DfPanZoomOptions>(DF_PAN_ZOOM_OPTIONS);

    private readonly resizeObserver$ = inject(ResizeObserverService);
    private readonly zoom$ = new BehaviorSubject<number>(DF_PAN_ZOOM_INITIAL_SCALE);
    private readonly coordinates$ = new BehaviorSubject<DfPoint>(INITIAL_COORDINATES);
    private readonly manualZoomAnimation$ = new Subject<boolean>();
    private readonly dragStage$ = new Subject<DfDragDropStage>();

    @Output()
    protected readonly scale = new EventEmitter<number>();

    protected readonly zoomAnimationDuration = this.panZoomOptions.zoomAnimationDuration;
    protected readonly cursor$ = this.dragStage$.pipe(
        map((stage) => (stage === DfDragDropStage.Move ? 'grabbing' : 'initial')),
        startWith('initial'),
    );

    protected readonly transitioned$ = merge(
        this.manualZoomAnimation$,
        this.dragStage$.pipe(
            map((stage: DfDragDropStage) => stage !== DfDragDropStage.Move),
        ),
        fromEvent(this.el.nativeElement, 'touchmove', {passive: true}).pipe(
            throttleTime(16, animationFrameScheduler, {leading: true, trailing: true}),
            map(DF_FALSE_HANDLER),
        ),
        fromEvent(this.el.nativeElement, 'wheel', {passive: true}).pipe(
            throttleTime(16, animationFrameScheduler, {leading: true, trailing: true}),
            map(DF_FALSE_HANDLER),
        ),
    );

    protected readonly wrapperTransform$ = combineLatest([
        this.coordinates$.pipe(
            tap(({x, y}: DfPoint) => {
                this.panZoomService.panzoomModel.x = x;
                this.panZoomService.panzoomModel.y = y;
            }),
            map(({x, y}: DfPoint) => `${dfPx(x)}, ${dfPx(y)}`),
        ),
        this.zoom$.pipe(
            tap((zoom: number) => {
                this.scale.emit(Math.round(zoom * 100));
                this.panZoomService.panzoomModel.zoom = zoom;
            }),
        ),
    ]).pipe(
        map(([translate, zoom]) => `translate(${translate}) scale(${zoom}) rotate(0deg)`),
    );

    protected readonly panZoomContainerTransform$: Observable<string> =
        this.resizeObserver$.pipe(
            map((entries: readonly ResizeObserverEntry[]) => entries[0]!.contentRect),
            map((rootSize: DOMRectReadOnly) => {
                let translate = '';
                const {
                    leftPosition: panZoomLeftPosition,
                    topPosition: panZoomTopPosition,
                } = this.panZoomOptions;

                if (panZoomLeftPosition || panZoomLeftPosition === 0) {
                    const offset = (rootSize.width / 2) * -1 + panZoomLeftPosition;

                    this.panZoomService.panzoomModel.offsetX = offset * -1;

                    translate = `translateX(${offset}px)`;
                } else {
                    this.panZoomService.panzoomModel.offsetX = 0;
                }

                if (panZoomTopPosition || panZoomTopPosition === 0) {
                    const offset = (rootSize.height / 2) * -1 + panZoomTopPosition;

                    this.panZoomService.panzoomModel.offsetY = offset * -1;

                    translate = `${translate}translateY(${offset}px)`;
                } else {
                    this.panZoomService.panzoomModel.offsetY = 0;
                }

                return translate;
            }),
        );

    public resetPanzoom(): void {
        this.zoom$.next(DF_PAN_ZOOM_INITIAL_SCALE);
        this.coordinates$.next(INITIAL_COORDINATES);
    }

    public setScale(scale: number): void {
        const viewportW = this.el.nativeElement.offsetWidth;
        const viewportH = this.el.nativeElement.offsetHeight;

        this.manualZoomAnimation$.next(true);
        this.aplicarZoom(scale, { clientX: viewportW / 2, clientY: viewportH / 2 });

        timer(this.zoomAnimationDuration)
            .pipe(take(1))
            .subscribe(() => this.manualZoomAnimation$.next(false));
    }

    public zoomIn(): void {
        const { zoomStep, maxZoom } = this.panZoomOptions;
        // const viewportW = this.el.nativeElement.offsetWidth;
        // const viewportH = this.el.nativeElement.offsetHeight;

        const next = Math.min(this.zoom$.value + zoomStep, maxZoom);
        this.setScale(next);
    }

    public zoomOut(): void {
        const { zoomStep, minZoom } = this.panZoomOptions;
        // const viewportW = this.el.nativeElement.offsetWidth;
        // const viewportH = this.el.nativeElement.offsetHeight;

        const next = Math.max(this.zoom$.value - zoomStep, minZoom);
        this.setScale(next);
    }


    protected onPan({ distance, stage }: DfDragDrop): void {
        if (this.panZoomService.panzoomDisabled) return;

        this.dragStage$.next(stage);

        const alvoX = this.coordinates$.value.x + distance.deltaX;
        const alvoY = this.coordinates$.value.y + distance.deltaY;
        // const snapNoFim = stage === DfDragDropStage.End;

        this.coordinates$.next(
            this.getGuardedCoordinates(alvoX, alvoY, false)
        );

        // 👇 no pan NÃO centraliza
        // this.coordinates$.next(this.getGuardedCoordinates(alvoX, alvoY, false));
    }



    protected onZoom({clientX, clientY, delta}: DfZoom): void {
        const {x: offsetX, y: offsetY} = this.drawFlowRootElement.getBoundingClientRect();

        this.processZoom(clientX - offsetX, clientY - offsetY, delta);
    }

    private aplicarZoom(newScale: number, anchor: { clientX: number; clientY: number }): void {
        const oldScale = this.zoom$.value;
        const { minZoom, maxZoom } = this.panZoomOptions;
        const scale = dfClamp(newScale, minZoom, maxZoom);

        const center = this.getScaleCenter(anchor, this.coordinates$.value, oldScale);

        const moveX = center.x * oldScale - center.x * scale;
        const moveY = center.y * oldScale - center.y * scale;

        const alvoX = this.coordinates$.value.x + moveX;
        const alvoY = this.coordinates$.value.y + moveY;

        this.zoom$.next(scale);
        this.coordinates$.next(this.getGuardedCoordinates(alvoX, alvoY, true));

    }


    private processZoom(clientX: number, clientY: number, delta: number): void {
        const oldScale = this.zoom$.value;
        const newScale = oldScale + delta;
        this.aplicarZoom(newScale, { clientX, clientY });
    }


    // private debugPan = true;
    // private ultimoLog?: {
    //     zoom: number;
    //     viewportW: number;
    //     viewportH: number;
    //     minX: number; maxX: number;
    //     minY: number; maxY: number;
    //     worldW: number; worldH: number;
    //     bounds: string;
    // };

    private getGuardedCoordinates(x: number, y: number, centralizarQuandoCouber = false): DfPoint {
        const bounds = this.panZoomService.documentBounds;
        const zoom = this.zoom$.value;

        const viewportW = this.el.nativeElement.offsetWidth;
        const viewportH = this.el.nativeElement.offsetHeight;

        if (!viewportW || !viewportH) return { x, y };

        const padding = this.panZoomOptions.padding;

        const centroViewportX = viewportW / 2;
        const centroViewportY = viewportH / 2;

        const deslocX = -this.panZoomService.panzoomModel.offsetX;
        const deslocY = -this.panZoomService.panzoomModel.offsetY;

        const xLeft = padding - centroViewportX - deslocX - bounds.minX * zoom;
        const xRight = (viewportW - padding) - centroViewportX - deslocX - bounds.maxX * zoom;
        let minX = Math.min(xLeft, xRight);
        let maxX = Math.max(xLeft, xRight);

        const yTop = padding - centroViewportY - deslocY - bounds.minY * zoom;
        const yBottom = (viewportH - padding) - centroViewportY - deslocY - bounds.maxY * zoom;
        let minY = Math.min(yTop, yBottom);
        let maxY = Math.max(yTop, yBottom);

        const worldW = (bounds.maxX - bounds.minX) * zoom;
        const worldH = (bounds.maxY - bounds.minY) * zoom;

        const cabeX = worldW + padding * 2 <= viewportW;
        const cabeY = worldH + padding * 2 <= viewportH;

        if (cabeX && !centralizarQuandoCouber) {
            const freeX = viewportW - worldW;
            const halfFreeX = freeX / 2;

            minX = -halfFreeX;
            maxX = halfFreeX;
        }

        if (cabeY && !centralizarQuandoCouber) {
            const freeY = viewportH - worldH;
            const halfFreeY = freeY / 2;

            minY = -halfFreeY;
            maxY = halfFreeY;
        }


        const xCentro = (minX + maxX) / 2;
        const yCentro = (minY + maxY) / 2;

        const travarX = cabeX && centralizarQuandoCouber;
        const travarY = cabeY && centralizarQuandoCouber;

        const xClamp = dfClamp(x, minX, maxX);
        const yClamp = dfClamp(y, minY, maxY);

        const xFinal = travarX ? xCentro : xClamp;
        const yFinal = travarY ? yCentro : yClamp;

        const leftTela = centroViewportX + xFinal + deslocX + bounds.minX * zoom;
        const rightTela = centroViewportX + xFinal + deslocX + bounds.maxX * zoom;
        const topTela = centroViewportY + yFinal + deslocY + bounds.minY * zoom;
        const bottomTela = centroViewportY + yFinal + deslocY + bounds.maxY * zoom;

        console.groupCollapsed('[PAN CHECK]');
        console.log('zoom', zoom);
        console.log('viewport', { viewportW, viewportH });
        console.log('bounds', bounds);
        console.log('worldPx', { worldW, worldH });
        console.log('cabe', { cabeX, cabeY }, 'centralizarQuandoCouber', centralizarQuandoCouber);
        console.log('limites', { x: { minX, maxX }, y: { minY, maxY } });
        console.log('entrada', { x, y });
        console.log('clamp', { x: xClamp, y: yClamp });
        console.log('saida', { x: xFinal, y: yFinal });
        console.log('tela', {
            leftTela,
            rightTela,
            topTela,
            bottomTela,
            esperado: {
                leftMin: padding,
                rightMax: viewportW - padding,
                topMin: padding,
                bottomMax: viewportH - padding,
            },
        });
        console.groupEnd();

        return { x: xFinal, y: yFinal };
    }









    private getScaleCenter(
        {clientX, clientY}: {clientX: number; clientY: number},
        {x, y}: DfPoint,
        scale: number,
    ): DfPoint {
        const {offsetWidth, offsetHeight} = this.el.nativeElement;

        return {
            x: (clientX - x - offsetWidth / 2) / scale,
            y: (clientY - y - offsetHeight / 2) / scale,
        };
    }



}
