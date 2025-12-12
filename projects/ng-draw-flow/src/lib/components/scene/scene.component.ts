import {CommonModule} from '@angular/common';
import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    DestroyRef,
    EventEmitter,
    forwardRef,
    inject,
    type OnInit,
    Output,
    type Signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {type ControlValueAccessor, NG_VALUE_ACCESSOR} from '@angular/forms';
import {filter} from 'rxjs';

import {
    type DfDataConnection,
    type DfDataInitialNode,
    type DfDataModel,
    type DfDataNode,
    type DfEvent,
} from '../../ng-draw-flow.interfaces';
import {NgDrawFlowStoreService} from '../../services/ng-draw-flow-store.service';
import {INVALID_NODES} from '../../validators/invalid-nodes.token';
import {ConnectionComponent} from '../connections/connection/connection.component';
import {ConnectionsService} from '../connections/connections.service';
import {DraftConnectionComponent} from '../connections/draft-connection/draft-connection.component';
import {DraftConnectionService} from '../connections/draft-connection/draft-connection.service';
import {NodeComponent} from '../node/node.component';
import {DF_PAN_ZOOM_OPTIONS} from '../pan-zoom/pan-zoom.options';
import { PanZoomService } from '../pan-zoom/pan-zoom.service';

@Component({
    standalone: true,
    selector: 'df-scene',
    imports: [CommonModule, ConnectionComponent, DraftConnectionComponent, NodeComponent],
    templateUrl: './scene.component.html',
    styleUrls: ['./scene.component.less'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => SceneComponent),
            multi: true,
        },
    ],
    host: {
        'data-element': 'scene',
        '[style.height.px]': 'this.panSize',
        '[style.width.px]': 'this.panSize',
    },
})
export class SceneComponent implements ControlValueAccessor, OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly connectionsService = inject(ConnectionsService);
    private readonly draftConnectionService = inject(DraftConnectionService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly store = inject(NgDrawFlowStoreService);

    @Output()
    protected readonly nodeSelected = new EventEmitter<DfDataNode>();

    @Output()
    protected readonly nodeMoved = new EventEmitter<DfEvent<DfDataNode>>();

    @Output()
    protected readonly nodeDeleted = new EventEmitter<DfEvent<DfDataNode>>();

    @Output()
    protected readonly connectionCreated = new EventEmitter<DfEvent<DfDataConnection>>();

    @Output()
    protected readonly connectionDeleted = new EventEmitter<DfEvent<DfDataConnection>>();

    @Output()
    protected readonly connectionSelected = new EventEmitter<DfDataConnection>();

    protected isConnectionCreating$ = this.draftConnectionService.isConnectionCreating$;
    protected readonly panSize = inject(DF_PAN_ZOOM_OPTIONS).panSize;
    protected model!: DfDataModel;
    protected $invalidNodes: Signal<string[]> = inject(INVALID_NODES);

    public ngOnInit(): void {
        this.initializeConnectionsSubscription();
    }

    public writeValue(value: DfDataModel): void {
        if (!value) {
            return;
        }

        this.model = value;
        this.store.updateDataModel(this.model);
        this.connectionsService.addConnections(this.model.connections);

        this.atualizarDocumentBounds();
        this.cdr.markForCheck();

    }
    panZoomService = inject(PanZoomService);
    private atualizarDocumentBounds(): void {
        const nos = (this.model?.nodes ?? []) as any[];

        if (!nos.length) {
            this.panZoomService.documentBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
            console.log('[BOUNDS] vazio');
            return;
        }

        const larguraPadrao = 178;
        const alturaPadrao = 56;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        let noMinX: any = null;
        let noMinY: any = null;
        let noMaxX: any = null;
        let noMaxY: any = null;

        for (const no of nos) {
            const px = Number(no?.position?.x ?? no?.x ?? 0);
            const py = Number(no?.position?.y ?? no?.y ?? 0);

            const w = Number(no?.width ?? larguraPadrao);
            const h = Number(no?.height ?? alturaPadrao);

            const x2 = px + w;
            const y2 = py + h;

            if (px < minX) { minX = px; noMinX = { id: no?.id, px, py, w, h }; }
            if (py < minY) { minY = py; noMinY = { id: no?.id, px, py, w, h }; }
            if (x2 > maxX) { maxX = x2; noMaxX = { id: no?.id, px, py, w, h, x2 }; }
            if (y2 > maxY) { maxY = y2; noMaxY = { id: no?.id, px, py, w, h, y2 }; }
        }

        if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
            this.panZoomService.documentBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
            console.warn('[BOUNDS] inválido, reset', { minX, minY, maxX, maxY });
            return;
        }

        const bounds = { minX, minY, maxX, maxY };
        this.panZoomService.documentBounds = bounds;

        console.groupCollapsed('[BOUNDS] atualizado');
        console.log('bounds', bounds);
        console.log('qtd nós', nos.length);
        console.log('minX', noMinX);
        console.log('maxX', noMaxX);
        console.log('minY', noMinY);
        console.log('maxY', noMaxY);
        console.groupEnd();
    }


    public registerOnChange(fn: any): void {
        this.onChange = fn;
    }

    public registerOnTouched(fn: any): void {
        this.onTouched = fn;
    }

    protected onConnectionCreated(connection: DfDataConnection): void {
        this.connectionsService.addConnections([connection]);
        this.model = {
            ...this.model,
            connections: [...this.model.connections, connection],
        };
        const event: DfEvent<DfDataConnection> = {
            target: connection,
            model: this.model,
        };

        this.store.emitConnectionCreated(event);
        this.connectionCreated.emit(event);
    }

    protected onConnectionDeleted(connection: DfDataConnection): void {
        this.model = {
            ...this.model,
            connections: this.model.connections.filter(
                (existing) => !this.isSameConnection(existing, connection),
            ),
        };
        const event: DfEvent<DfDataConnection> = {
            target: connection,
            model: this.model,
        };

        this.store.emitConnectionDeleted(event);
        this.connectionDeleted.emit(event);
    }

    protected onConnectionSelected(connection: DfDataConnection): void {
        this.connectionSelected.emit(connection);
    }

    protected onConnectorDeleted(connectorId: string): void {
        this.connectionsService.removeConnectionsByConnectorId(connectorId);
        this.cdr.detectChanges();
    }

    protected onNodeMoved(updated: DfDataNode): void {
        this.model = {
            ...this.model,
            nodes: this.model.nodes.map((n) => (n.id === updated.id ? updated : n)),
        };
        const event: DfEvent<DfDataNode> = {
            target: updated,
            model: this.model,
        };
        
        this.store.emitNodeMoved(event);
        this.nodeMoved.emit(event);
        this.atualizarDocumentBounds();
    }

    protected onNodeDeleted(id: string): void {
        const deleted: DfDataNode = this.model.nodes.find(
            (n) => n.id === id,
        ) as DfDataNode;


        this.model = {
            ...this.model,
            nodes: this.model.nodes.filter((n) => n.id !== id),
        };
        
        const event: DfEvent<DfDataNode> = {target: deleted, model: this.model};
        
        this.store.emitNodeDeleted(event);
        this.nodeDeleted.emit(event);
        this.emitConnectionDeletedByNodeId(id);
        this.connectionsService.removeConnectionsByNodeId(id);
        this.atualizarDocumentBounds();
    }

    protected onNodeSelected(node: DfDataNode): void {
        this.nodeSelected.emit(node);
    }

    protected trackByNodeId(_: number, node: DfDataInitialNode | DfDataNode): string {
        return node.id;
    }

    protected trackByConnectionsFn(_index: number, connection: DfDataConnection): string {
        return `${connection.source.nodeId}-${connection.source.connectorId}to${connection.target.nodeId}-${connection.target.connectorId}`;
    }

    private initializeConnectionsSubscription(): void {
        this.connectionsService.connections$
            .pipe(
                filter(() => !!this.model),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe((connections: DfDataConnection[]) => {
                this.model.connections = connections;
                this.store.updateDataModel(this.model);
                this.cdr.markForCheck();
            });
    }

    private emitConnectionDeletedByNodeId(nodeId: string): void {
        this.connectionsService.connections$.value
            .filter(
                (connection) =>
                    connection.source.nodeId === nodeId ||
                    connection.target.nodeId === nodeId,
            )
            ?.forEach((connection) => {
                this.model = {
                    ...this.model,
                    connections: this.model.connections.filter(
                        (existing) => !this.isSameConnection(existing, connection),
                    ),
                };
                const event: DfEvent<DfDataConnection> = {
                    target: connection,
                    model: this.model,
                };

                this.store.emitConnectionDeleted(event);
                this.connectionDeleted.emit(event);
            });
    }

    private isSameConnection(left: DfDataConnection, right: DfDataConnection): boolean {
        return (
            left.source.nodeId === right.source.nodeId &&
            left.source.connectorId === right.source.connectorId &&
            left.target.nodeId === right.target.nodeId &&
            left.target.connectorId === right.target.connectorId
        );
    }

    // @ts-ignore
    private onChange: (value: DfDataModel) => void = (_: DfDataModel) => {};
    // @ts-ignore
    private onTouched: () => void = () => {};
}
