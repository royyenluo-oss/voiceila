/**
 * 语音录音桥接页（第 2 期）
 * H5 通过 wx.miniProgram.navigateTo({ url: '/pages/voice-record/voice-record' }) 唤起
 */
const recorder = wx.getRecorderManager();

Page({
  data: {
    recording: false,
    statusText: "按住下方按钮说话",
  },

  onLoad() {
    recorder.onStop((res) => {
      this.setData({ recording: false, statusText: "录音完成，第 2 期将上传识别" });
      // TODO: 上传 /api/asr/transcribe 并通过 eventChannel 回传 H5
      console.log("voice-record tempFilePath", res.tempFilePath);
    });
    recorder.onError((err) => {
      this.setData({ recording: false, statusText: err.errMsg || "录音失败" });
    });
  },

  onStartRecord() {
    this.setData({ recording: true, statusText: "录音中…" });
    recorder.start({
      duration: 60000,
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 48000,
      format: "pcm",
    });
  },

  onStopRecord() {
    if (!this.data.recording) return;
    recorder.stop();
  },

  onBack() {
    wx.navigateBack();
  },
});
