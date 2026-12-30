import { takeReturnedMarks, type OwnMark } from "./returned-marks";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<{ source: Uint8Array; floorId: string; own: OwnMark[] }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

workerScope.onmessage = ({ data }) => {
  void takeReturnedMarks(data.source, data.floorId, data.own).then(
    (result) => workerScope.postMessage({ result }, result.bytes ? [result.bytes.buffer] : []),
    () => workerScope.postMessage({ result: null }, []),
  );
};
