declare module "dmn-js" {
  // The package's main entry (`lib/index.js`) defaults to the read-only
  // Viewer (no palette, no editing). Kept for any consumer that explicitly
  // wants the Viewer; the editor should import "dmn-js/lib/Modeler".
  const DmnViewer: any;
  export default DmnViewer;
}

declare module "dmn-js/lib/Modeler" {
  const DmnModeler: any;
  export default DmnModeler;
}