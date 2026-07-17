"use client";

import { H5StoreDropdown } from "@/components/sales/h5/H5StoreDropdown";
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
      <header className="inbound-h5__header">
        <H5StoreDropdown />
      </header>

      <div className="inbound-h5__body">
        <div className="inbound-h5__grid">
          <button
            type="button"
            className="inbound-h5__card"
            disabled={recognizing}
            onClick={onCamera}
          >
            <span className="inbound-h5__icon-wrap inbound-h5__icon-wrap--camera">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/h5-inbound/icon-camera.png" alt="" />
            </span>
            <span className="inbound-h5__card-label">拍照识别</span>
          </button>

          <button
            type="button"
            className="inbound-h5__card"
            disabled={recognizing}
            onClick={onAlbum}
          >
            <span className="inbound-h5__icon-wrap inbound-h5__icon-wrap--album">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/h5-inbound/icon-album.png" alt="" />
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/h5-inbound/icon-excel.png" alt="" />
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
