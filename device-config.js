// BLE 연결 규격 임시 설정입니다. 현재 mode가 "demo"라 실제 BLE 연결에는 사용하지 않습니다.
// 펌웨어 담당자가 실제 GATT UUID와 명령/응답을 알려주면 아래 값들을 맞추세요.
window.DEVICE_CONFIG = Object.freeze({
  mode: "demo",
  ble: Object.freeze({
    deviceNamePrefix: "PILL",
    // 아래 UUID는 형식 예시용 더미입니다. EWM104-BT09SP의 실제 GATT UUID가 아닙니다.
    serviceUuid: "00000000-0000-4000-8000-000000000001",
    writeCharacteristicUuid: "00000000-0000-4000-8000-000000000002",
    notifyCharacteristicUuid: "00000000-0000-4000-8000-000000000003",
    // 앱 → 기기, 기기 → 앱 데이터도 펌웨어와 합의할 임시 문자열입니다.
    dispenseCommand: "DISPENSE\\n",
    dispenseSuccessResponse: "DISPENSE_OK",
    dispenseFailureResponse: "DISPENSE_FAIL"
  }),
  demo: Object.freeze({
    devices: Object.freeze([{ id: "PILL-001", name: "하루약 투출기 (시연)" }]),
    dispenseResponse: "DISPENSE_OK"
  })
});
