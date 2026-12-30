import { proof, printCatalog } from "./print.js";

self.onmessage = ({data}) => {
  try {
    self.postMessage(data.operation==="catalog" ? {status:"ok",catalog:printCatalog} :
      proof(data.source, data.parameters));
  } catch (error) {
    self.postMessage({status:"validation_error",error:{code:"PRINT",message:String(error)}});
  }
};
