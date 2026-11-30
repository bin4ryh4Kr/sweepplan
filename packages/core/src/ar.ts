import { Capacitor, registerPlugin } from "@capacitor/core";
import { floorMeasurement, type ArMeasurement } from "./roomGeometry";

type NativeRoomMeasure = { measure(): Promise<ArMeasurement> };
const plugin = registerPlugin<NativeRoomMeasure>("RoomMeasure");

export async function measureRoomFloor() {
  if (Capacitor.getPlatform() !== "android")
    throw new Error("AR floor measurement is available in the Android apps.");
  return floorMeasurement(await plugin.measure());
}
