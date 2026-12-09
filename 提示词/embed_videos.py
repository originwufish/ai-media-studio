# -*- coding: utf-8 -*-
"""
通过Word COM接口将mp4视频嵌入到Word文档中
在每个"结果视频"链接后插入可播放的视频对象
"""
import os
import win32com.client as win32
from win32com.client import constants

BASE_DIR = r"C:\Users\28572\Documents\xwechat_files\wxid_x5spl362fmil22_a766\msg\file\2026-08\提示词"
RESULT_DIR = os.path.join(BASE_DIR, "结果文件")
DOC_PATH = os.path.join(BASE_DIR, "视频生成提示词与成果汇总.docx")

# 视频文件列表（按文档中出现顺序）
VIDEO_FILES = [
    "结果1.mp4",
    "结果2.mp4",
    "结果3.mp4",
    "结果4.mp4",
    "结果5-1.mp4",
    "结果5-2.mp4",
    "结果5-3.mp4",
    "结果6.mp4",
]


def embed_videos():
    # 启动Word
    word = win32.gencache.EnsureDispatch('Word.Application')
    word.Visible = False
    word.DisplayAlerts = False

    try:
        # 打开文档
        doc = word.Documents.Open(DOC_PATH)
        print(f"已打开文档: {DOC_PATH}")

        # 使用查找功能定位每个"结果视频："文本，在其后插入视频
        for video_name in VIDEO_FILES:
            video_path = os.path.join(RESULT_DIR, video_name)
            if not os.path.exists(video_path):
                print(f"  跳过（文件不存在）: {video_name}")
                continue

            # 查找视频文件名文本
            find = word.Selection.Find
            find.ClearFormatting()
            find.Text = video_name
            find.Forward = True
            find.Wrap = 0  # wdFindStop
            find.Format = False
            find.MatchCase = False
            find.MatchWholeWord = False

            found = find.Execute()
            if found:
                # 找到后，将光标移到该段落末尾
                word.Selection.EndKey(Unit=5)  # wdLine
                word.Selection.TypeParagraph()  # 换行

                # 插入视频
                # AddVideo 方法: FileName, LinkToFile, SaveWithDocument
                # SaveWithDocument=True 表示嵌入到文档中
                try:
                    inline_shape = word.Selection.InlineShapes.AddVideo(
                        FileName=video_path,
                        LinkToFile=False,
                        SaveWithDocument=True
                    )
                    # 设置视频显示宽度（厘米转磅：1cm ≈ 28.35磅）
                    inline_shape.Width = 28.35 * 12  # 12cm宽
                    print(f"  已嵌入视频: {video_name}")
                except Exception as e:
                    print(f"  嵌入视频失败 {video_name}: {e}")
                    # 备选方案：作为对象嵌入
                    try:
                        word.Selection.InlineShapes.AddOLEObject(
                            FileName=video_path,
                            LinkToFile=False,
                            DisplayAsIcon=True
                        )
                        print(f"  已作为OLE对象嵌入: {video_name}")
                    except Exception as e2:
                        print(f"  OLE嵌入也失败: {e2}")
            else:
                print(f"  未找到文本位置: {video_name}")

        # 保存文档
        doc.Save()
        print(f"\n文档已保存: {DOC_PATH}")
        print(f"文件大小: {os.path.getsize(DOC_PATH) / 1024 / 1024:.2f} MB")

        doc.Close()
    finally:
        word.Quit()


if __name__ == '__main__':
    embed_videos()
