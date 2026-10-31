import React from 'react';
import { useModalStack } from '../hooks/useModalStack';
import { useEscapeToClose } from '../hooks/useEscapeToClose';
import { brand } from '../config/brand';

interface DonationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * 赞赏支持弹层。
 *
 * 只用微信赞赏码：不做支付接入，不出现"开通/购买/解锁"这类词——一旦像付费换功能，
 * 性质就从自愿赞赏变成交易，踩支付合规和微信规则。
 *
 * 图片 public/donation-qr.png 由微信赞赏码海报裁出（602×602，白底 + 静区）。
 * 中间青绿小图是码的一部分，右下角金色点赞是微信自己叠上去的、压着数据模块，
 * 两者都不要抠。另：这码的定位图案是圆环不是标准方形，普通扫码 App 多半读不出，
 * 所以文案只承诺微信能扫，别写成"扫码即可"。
 */
const DonationModal: React.FC<DonationModalProps> = ({ isOpen, onClose }) => {
  useModalStack(isOpen);
  useEscapeToClose(isOpen, onClose);
  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donation-title"
        className="w-full max-w-sm overflow-y-auto rounded-3xl bg-white shadow-2xl"
        style={{ maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5">
          <h3 id="donation-title" className="text-base font-bold text-gray-900">
            赞赏支持
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="-mr-1 flex h-11 w-11 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 pb-6 text-center">
          <p className="mt-1 text-sm leading-6 text-gray-600">
            如果你觉得{brand.name}好用，可以请作者喝杯奶茶。
          </p>
          <p className="mt-1 text-xs leading-5 text-gray-500">
            赞赏完全自愿，不影响任何功能，也不会解锁额外内容。
          </p>

          <div className="mx-auto mt-4 w-fit rounded-2xl border border-gray-100 bg-white p-2 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/donation-qr.png"
              alt={`${brand.name}作者的微信赞赏码`}
              width={220}
              height={220}
              className="block h-[220px] w-[220px] rounded-xl"
            />
          </div>
          <p className="mt-3 text-sm font-semibold text-gray-800">用微信扫一扫</p>
          <p className="mt-1 text-xs leading-5 text-gray-500">
            手机上可以先保存图片，再到微信「扫一扫 → 相册」选它。
          </p>

          <div className="mt-4 flex items-center justify-center gap-4 text-xs">
            <a
              href="/donation-qr.png"
              download={`${brand.name}-赞赏码.png`}
              className="text-pink-600 underline decoration-dotted underline-offset-2 transition hover:text-pink-700"
            >
              保存图片
            </a>
            <button
              type="button"
              onClick={onClose}
              className="text-gray-400 underline decoration-dotted underline-offset-2 transition hover:text-gray-600"
            >
              以后再说
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DonationModal;
