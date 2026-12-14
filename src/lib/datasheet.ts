export const productData = {
  "MM-PID-03": {
    "titleKey": "MM-PID-03 // PID_CONTROLLER",
    "descKey": "PID_DESC",
    "specs": [
      { key: "COMP_EQUIP", value: "PID_S1" },
      { key: "SENS_INP", value: "PID_S2" },
      { key: "MCU", value: "STM32F103C8T6" },
      { key: "COMM_PROT", value: "Modbus RTU / RS485" }
    ]
  },
  "MM-MIX-02": {
    "titleKey": "MM-MIX-02 // AC_MOTOR_CONTROLLER",
    "descKey": "MIX_DESC",
    "specs": [
      { key: "MOTOR_TYP", value: "AC Induction / BLDC" },
      { key: "CTRL_TECH", value: "MIX_S2" },
      { key: "SPEED_RNG", value: "MIX_S3" },
      { key: "SAFETY", value: "MIX_S4" }
    ]
  },
  "MM-LAM-01": {
    "titleKey": "MM-LAM-01 // LAMINAR_HOOD_CONTROLLER",
    "descKey": "LAM_DESC",
    "specs": [
      { key: "FAN_CTRL", value: "LAM_S1" },
      { key: "FILTR", value: "LAM_S2" },
      { key: "UI", value: "LAM_S3" },
      { key: "STD", value: "LAM_S4" }
    ]
  }
};

// Phase 10: Dormant Lot QR Sticker Generator (ready to flip to true whenever thermal batch labels are desired)
export const ENABLE_LOT_QR = false;

export interface LotStickerPayload {
  workOrderId: string;
  kitCode: string;
  batchDate: string;
  operatorCode: string;
}

export function buildLotStickerSvg(payload: LotStickerPayload): string {
  const code = `${payload.workOrderId}|${payload.kitCode}|${payload.batchDate}|${payload.operatorCode}`;
  // Deterministic compact matrix visual for thermal sticker preview
  let cells = '';
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const charCode = code.charCodeAt((r * 11 + c) % code.length);
      const isFinder = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      if (isFinder || ((charCode + r * 7 + c * 13) % 3 === 0)) {
        cells += `<rect x="${10 + c * 6}" y="${10 + r * 6}" width="5" height="5" fill="#000"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="90" viewBox="0 0 240 90"><rect width="240" height="90" fill="#fff"/>${cells}<text x="86" y="28" font-family="monospace" font-size="11" font-weight="bold" fill="#000">${payload.workOrderId}</text><text x="86" y="46" font-family="monospace" font-size="10" fill="#111">${payload.kitCode}</text><text x="86" y="64" font-family="monospace" font-size="9" fill="#333">${payload.batchDate} · ${payload.operatorCode}</text></svg>`;
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const str = String(v ?? '');
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

