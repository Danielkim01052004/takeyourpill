// EWM104-BT09SP 기본 GATT 규격과 앱-펌웨어 메시지입니다.
// 앱 → BLE FFF2 → 모듈 UART → STM32, STM32 UART → 모듈 BLE FFF1 알림 → 앱
window.DEVICE_CONFIG = Object.freeze({
  ble: Object.freeze({
    serviceUuid: 0xFFF0,
    writeCharacteristicUuid: 0xFFF2,
    notifyCharacteristicUuid: 0xFFF1,
    dispenseCommand: "DISPENSE\\n",
    dispenseSuccessResponse: "SUCCESS",
    dispenseFailureResponse: "FAIL",
    responseTimeoutMs: 20000
  })
});
