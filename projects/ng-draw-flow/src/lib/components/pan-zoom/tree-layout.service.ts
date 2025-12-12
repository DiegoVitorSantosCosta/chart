import { Injectable } from '@angular/core';

export type DfNo = {
    id: string;
    paiId: string | null;
    posicao: { x: number; y: number };
    tamanho?: { largura: number; altura: number };
};

export type DfModeloArvore = { nos: DfNo[] };

@Injectable({ providedIn: 'root' })
export class TreeLayoutService {
    aplicar(modelo: DfModeloArvore, op?: { espacoX?: number; espacoY?: number; larguraNo?: number; alturaNo?: number }): DfModeloArvore {
        const espacoX = op?.espacoX ?? 48;
        const espacoY = op?.espacoY ?? 70;
        const larguraNoPadrao = op?.larguraNo ?? 200;
        const alturaNoPadrao = op?.alturaNo ?? 60;

        const porId = new Map(modelo.nos.map((n) => [n.id, n]));
        const filhos = new Map<string, string[]>();
        for (const n of modelo.nos) {
            if (!n.paiId) continue;
            if (!filhos.has(n.paiId)) filhos.set(n.paiId, []);
            filhos.get(n.paiId)!.push(n.id);
        }

        const raiz = modelo.nos.find((n) => !n.paiId)?.id ?? modelo.nos[0]?.id;
        if (!raiz) return modelo;

        const larguraSub = new Map<string, number>();

        const larguraNo = (id: string) => (porId.get(id)?.tamanho?.largura ?? larguraNoPadrao);
        const alturaNo = (id: string) => (porId.get(id)?.tamanho?.altura ?? alturaNoPadrao);

        const medir = (id: string): number => {
            const lista = filhos.get(id) ?? [];
            if (lista.length === 0) {
                const w = larguraNo(id);
                larguraSub.set(id, w);
                return w;
            }

            let soma = 0;
            for (const f of lista) soma += medir(f);
            soma += espacoX * (lista.length - 1);

            const w = Math.max(larguraNo(id), soma);
            larguraSub.set(id, w);
            return w;
        };

        const posicionar = (id: string, xCentro: number, yTopo: number): void => {
            const no = porId.get(id);
            if (!no) return;

            const wNo = larguraNo(id);
            const hNo = alturaNo(id);

            no.posicao = { x: xCentro - wNo / 2, y: yTopo };

            const lista = filhos.get(id) ?? [];
            if (lista.length === 0) return;

            const wTotal = larguraSub.get(id)!;
            let cursor = xCentro - wTotal / 2;

            for (const f of lista) {
                const wFilho = larguraSub.get(f)!;
                const centroFilho = cursor + wFilho / 2;
                posicionar(f, centroFilho, yTopo + hNo + espacoY);
                cursor += wFilho + espacoX;
            }
        };

        medir(raiz);
        posicionar(raiz, 0, 0);

        return { nos: [...modelo.nos] };
    }

    ehDescendente(modelo: DfModeloArvore, possivelPaiId: string, noId: string): boolean {
        const porId = new Map(modelo.nos.map((n) => [n.id, n]));
        let atual = porId.get(possivelPaiId);
        while (atual) {
            if (atual.paiId === noId) return true;
            atual = atual.paiId ? porId.get(atual.paiId) : undefined;
        }
        return false;
    }
}
