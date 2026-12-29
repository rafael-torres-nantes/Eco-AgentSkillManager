// Só o que o painel usa do VS Code, para testá-lo fora do editor.
export const enviadas = [];
export const espaco = { pastas: [{ uri: { fsPath: process.cwd() } }] };
export const config = {};
export class EventEmitter { event = () => undefined; fire() {} }
export class TreeItem { constructor(label) { this.label = label; } }
export class ThemeIcon {}
export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };
let descartado = false;
let aoDescartar = () => undefined;
export const Uri = { file: (fsPath) => ({ fsPath }), joinPath: (base, ...partes) => ({ fsPath: [base.fsPath, ...partes].join('/'), toString: () => partes.join('/') }) };
export const ViewColumn = { One: 1 };
export const workspace = { get workspaceFolders() { return espaco.pastas; }, getConfiguration: () => ({ get: (chave) => config[chave] }), findFiles: async () => ['soma.py'], asRelativePath: (u) => u };
export const window = {
  createWebviewPanel: () => {
    descartado = false;
    const webview = { html: '', cspSource: 'x', asWebviewUri: (u) => u, onDidReceiveMessage: () => undefined, postMessage: async (m) => { enviadas.push(structuredClone(m)); } };
    return {
      get webview() { if (descartado) throw new Error('Webview is disposed'); return webview; },
      reveal: () => undefined,
      onDidDispose: (f) => { aoDescartar = f; },
      dispose: () => { descartado = true; aoDescartar(); },
    };
  },
};
