// Só o que o painel usa do VS Code, para testá-lo fora do editor.
export const enviadas = [];
export const espaco = { pastas: [{ uri: { fsPath: process.cwd() } }] };
let descartado = false;
let aoDescartar = () => undefined;
export const Uri = { joinPath: (base, ...partes) => ({ fsPath: [base.fsPath, ...partes].join('/'), toString: () => partes.join('/') }) };
export const ViewColumn = { One: 1 };
export const workspace = { get workspaceFolders() { return espaco.pastas; }, getConfiguration: () => ({ get: () => undefined }), findFiles: async () => ['soma.py'], asRelativePath: (u) => u };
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
