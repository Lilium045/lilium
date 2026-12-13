// Yapay zekâ modeli bu arka plan işçisinde çalışır; sayfa donmaz.
import { WebWorkerMLCEngineHandler } from "https://esm.run/@mlc-ai/web-llm";

const isleyici = new WebWorkerMLCEngineHandler();
self.onmessage = (mesaj) => isleyici.onmessage(mesaj);
