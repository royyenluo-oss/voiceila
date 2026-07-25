"use client";

import { H5IconAlbum, H5IconCamera, H5IconExcel } from "@/components/layout/H5TabIcons";
import "./inbound-page-h5.css";

type Props = {
  recognizing: boolean;
  onCamera: () => void;
  onAlbum: () => void;
  onExcel: () => void;
};

export function InboundPageH5({ recognizing, onCamera, onAlbum, onExcel }: Props) {
  return (
    <div className="inbound-h5 md:hidden">
      <div className="inbound-h5__body">
        <div className="inbound-h5__grid">
          <button type="button" className="inbound-h5__card" disabled={recognizing} onClick={onCamera}>
            <span className="inbound-h5__icon-wrap inbound-h5__icon-wrap--camera">
              <H5IconCamera active className="inbound-h5__svg-icon" size={32} />
            </span>
            <span className="inbound-h5__card-label">拍照识别</span>
          </button>

          <button type="button" className="inbound-h5__card" disabled={recognizing} onClick={onAlbum}>
            <span className="inbound-h5__icon-wrap inbound-h5__icon-wrap--album">
              <H5IconAlbum active className="inbound-h5__svg-icon" size={32} />
            </span>
            <span className="inbound-h5__card-label">相册上传</span>
          </button>

          <button
            type="button"
            className="inbound-h5__card inbound-h5__card--wide"
            disabled={recognizing}
            onClick={onExcel}
          >
            <span className="inbound-h5__icon-wrap inbound-h5__icon-wrap--excel">
              <H5IconExcel active className="inbound-h5__svg-icon" size={32} />
            </span>
            <span className="inbound-h5__card-text">
              <span className="inbound-h5__card-label">导入Excel</span>
              <span className="inbound-h5__card-sub">快速导入文档入库</span>
            </span>
          </button>
        </div>

        {recognizing ? <p className="inbound-h5__status">正在识别，请勿关闭页面…</p> : null}
      </div>
    </div>
  );
}
