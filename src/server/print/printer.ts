export interface EscPosPrinter {
  print(bytes: Uint8Array): Promise<void>;
}
