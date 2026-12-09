# -*- coding: utf-8 -*-
"""
根据提示词.txt生成Word文档，嵌入参考图片，链接参考音频和结果视频
"""
import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BASE_DIR = r"C:\Users\28572\Documents\xwechat_files\wxid_x5spl362fmil22_a766\msg\file\2026-08\提示词"
RESULT_DIR = os.path.join(BASE_DIR, "结果文件")
OUTPUT_FILE = os.path.join(BASE_DIR, "视频生成提示词与成果汇总.docx")


def set_cell_background(cell, color_hex):
    """设置表格单元格背景色"""
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), color_hex)
    tc_pr.append(shd)


def add_hyperlink(paragraph, url, text):
    """在段落中添加超链接"""
    part = paragraph.part
    r_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True
    )
    hyperlink = OxmlElement('w:hyperlink')
    hyperlink.set(qn('r:id'), r_id)
    new_run = OxmlElement('w:r')
    rPr = OxmlElement('w:rPr')
    # 蓝色下划线
    color = OxmlElement('w:color')
    color.set(qn('w:val'), '0563C1')
    rPr.append(color)
    u = OxmlElement('w:u')
    u.set(qn('w:val'), 'single')
    rPr.append(u)
    new_run.append(rPr)
    t = OxmlElement('w:t')
    t.text = text
    new_run.append(t)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)
    return hyperlink


def add_heading_styled(doc, text, level=1):
    """添加带样式的标题"""
    heading = doc.add_heading(text, level=level)
    for run in heading.runs:
        run.font.name = '微软雅黑'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    return heading


def add_normal_text(doc, text, bold=False, size=11):
    """添加普通段落文本"""
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.name = '宋体'
    run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    run.font.size = Pt(size)
    run.bold = bold
    return p


def add_image_with_caption(doc, img_path, caption, width=Inches(4.5)):
    """添加图片及图注"""
    if os.path.exists(img_path):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run()
        run.add_picture(img_path, width=width)
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap_run = cap.add_run(caption)
        cap_run.font.name = '宋体'
        cap_run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        cap_run.font.size = Pt(9)
        cap_run.font.color.rgb = RGBColor(100, 100, 100)
        cap_run.italic = True
    else:
        add_normal_text(doc, f"[图片缺失: {img_path}]", size=9)


def add_file_link(doc, label, file_path):
    """添加文件链接行"""
    p = doc.add_paragraph()
    run = p.add_run(label + "：")
    run.font.name = '宋体'
    run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    run.font.size = Pt(10)
    run.bold = True
    if os.path.exists(file_path):
        file_url = "file:///" + file_path.replace("\\", "/")
        add_hyperlink(p, file_url, os.path.basename(file_path))
        run2 = p.add_run(f"  ({file_path})")
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2.font.size = Pt(9)
        run2.font.color.rgb = RGBColor(120, 120, 120)
    else:
        run2 = p.add_run(f"[文件缺失: {file_path}]")
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2.font.size = Pt(9)
        run2.font.color.rgb = RGBColor(200, 0, 0)


def add_info_table(doc, rows_data):
    """添加信息表格"""
    table = doc.add_table(rows=len(rows_data), cols=2)
    table.style = 'Light Grid Accent 1'
    for i, (key, value) in enumerate(rows_data):
        cell0 = table.cell(i, 0)
        cell1 = table.cell(i, 1)
        cell0.text = key
        cell1.text = value
        for cell in [cell0, cell1]:
            for paragraph in cell.paragraphs:
                for run in paragraph.runs:
                    run.font.name = '宋体'
                    run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
                    run.font.size = Pt(10)
        set_cell_background(cell0, 'E8F0FE')
    doc.add_paragraph()


def main():
    doc = Document()

    # 设置默认字体
    style = doc.styles['Normal']
    font = style.font
    font.name = '宋体'
    font.size = Pt(11)
    style.element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    # ========== 封面标题 ==========
    title = doc.add_heading('', level=0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = title.add_run('视频生成提示词与成果汇总')
    run.font.name = '微软雅黑'
    run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    run.font.size = Pt(28)
    run.font.color.rgb = RGBColor(30, 60, 120)

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_run = subtitle.add_run('文生视频 · 单图生视频 · 首尾帧生视频 · 全能参考')
    sub_run.font.name = '微软雅黑'
    sub_run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    sub_run.font.size = Pt(14)
    sub_run.font.color.rgb = RGBColor(100, 100, 100)

    doc.add_paragraph()

    # 概述表格
    add_heading_styled(doc, '一、项目概览', level=1)
    add_info_table(doc, [
        ('生成模式', '文生视频 / 单图生视频 / 首尾帧生视频 / 全能参考'),
        ('参考图片数量', '11 张（参考图1 ~ 参考图11）'),
        ('参考音频数量', '2 个（参考音频1 ~ 参考音频2）'),
        ('结果视频数量', '8 个（结果1 ~ 结果6，含3个版本变体）'),
        ('底层模型', 'MiniMax H3（img2video 接口）'),
        ('文档生成日期', '2026-08-17'),
    ])

    # 模式说明
    add_heading_styled(doc, '二、生成模式说明', level=1)
    add_normal_text(doc, '本项目基于 /img2video 接口，通过 mode 参数选择不同生成模式：', bold=True)
    mode_table = doc.add_table(rows=5, cols=4)
    mode_table.style = 'Light Grid Accent 1'
    headers = ['模式', '中文含义', '参考图数量', '音频/视频']
    for i, h in enumerate(headers):
        cell = mode_table.cell(0, i)
        cell.text = h
        set_cell_background(cell, '4472C4')
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.font.color.rgb = RGBColor(255, 255, 255)
                run.bold = True
    modes = [
        ('（无）', '文生视频', '0', '无'),
        ('single', '单图生成视频', '1', '无'),
        ('first_last', '首尾帧生成视频', '2', '无'),
        ('universal', '全能参考生成视频', '1-6', '音频0-3 / 视频0-2'),
    ]
    for i, row in enumerate(modes, 1):
        for j, val in enumerate(row):
            cell = mode_table.cell(i, j)
            cell.text = val
    doc.add_paragraph()

    doc.add_page_break()

    # ========== 第一部分：文生视频 ==========
    add_heading_styled(doc, '三、文生视频（纯文本提示词）', level=1)
    add_normal_text(doc, '以下三个项目无需参考图片，直接通过文本提示词生成视频。', size=10)

    # 项目1：发光动画
    add_heading_styled(doc, '项目 1：发光动画（15s）', level=2)
    add_info_table(doc, [
        ('时长', '15 秒'),
        ('画幅', '16:9 横屏'),
        ('风格', '实拍昏暗室内与手绘发光动画融合'),
        ('参考文件', '无'),
        ('结果文件', '无（纯提示词脚本）'),
    ])
    add_normal_text(doc, '【画面描述】', bold=True)
    add_normal_text(doc, '暖色间接照明与小串灯点亮的、略微凌乱、充满生活感的房间。类似用手机单手持机拍摄的较强手震、轻微的焦点漂移、暗部噪点、自动曝光的轻微波动。不追求广告影像般的精致，而是个人在房间里偶然拍摄般的真实质感。')
    add_normal_text(doc, '【分镜时间线】', bold=True)
    timelines1 = [
        ('0~3秒', '画面左侧一只实拍的手被抬起，指尖生出白色手绘线条缠绕，逐渐变成另一只白色手的形状。白色手崩解变形为黄色小星星，拖曳尾迹飞向画面右下角的笔记本电脑。'),
        ('3~6秒', '黄色星星钻入笔记本电脑屏幕，屏幕上红色手绘线条激烈涂鸦奔窜，瞬间变形为红色爱心。爱心颤动化为蓝色漩涡，猛然从屏幕中飞出。'),
        ('6~10秒', '蓝色漩涡在墙壁上化作浅蓝色蝴蝶，向房间深处飞去。蝴蝶变形为粉色蛇形线条，沿墙壁、门板、地面爬行前进，在门中央卷成漩涡变身为一只形似小章鱼的手绘怪物。'),
        ('10~13秒', '冰箱门上出现黄色手绘光线与箭头，门猛然打开。青白色冰箱内部有一个长着眼睛和细长手脚的可爱汉堡角色，下一秒汉堡嘴巴骤然裂开变为拥有红色口腔和三角形尖牙的滑稽怪物。'),
        ('13~15秒', '镜头后退拍出房间全景，墙壁上方绘制出白色巨大眼睛轮廓，内部浮现鲜亮蓝色瞳孔。眼睛缓慢眨一下后瞬间变形为粉白色巨型笑脸与大量三角形牙齿，画面暗下结束。'),
    ]
    for t, desc in timelines1:
        p = doc.add_paragraph()
        run = p.add_run(t + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    add_normal_text(doc, '【动画风格要求】手绘动画不应是过于顺滑的CG，而是每一帧重新绘制般的粗糙帧动画。线条粗细、轮廓、涂色始终保持微妙抖动，保留蜡笔、粉笔、彩色铅笔、粗质画笔的质感。色彩以白、黄、浅蓝、粉、橙为核心，鲜艳且带有发光感。', size=10)
    add_normal_text(doc, '【声音设计】仅保留室内环境音、衣物摩擦声、脚步声、笔记本电脑细微操作音、冰箱开关声、手绘生物的轻微电子音与滑稽鸣叫声。禁止背景音乐。', size=10)

    doc.add_page_break()

    # 项目2：品牌广告
    add_heading_styled(doc, '项目 2：李宁品牌广告（15s）', level=2)
    add_info_table(doc, [
        ('时长', '15 秒'),
        ('画幅', '16:9 竖屏'),
        ('风格', '影视级光影，中国李宁高端运动时尚美学'),
        ('品牌', '中国李宁 / LI-NING'),
        ('参考文件', '无'),
        ('结果文件', '无（纯提示词脚本）'),
    ])
    add_normal_text(doc, '【整体风格】4K超清，60fps高帧顺滑，融合复古运动廓形与现代科技感，高饱和质感，多重中国红、金牌荣耀金、经典传承色系，动态模糊+粒子特效+胶片颗粒，热血运动氛围感。')
    add_normal_text(doc, '【品牌人设】黑色利落短发、中国运动员坚毅面容、酷飒运动气质、力量感十足，中国红+荣耀金撞色运动穿搭，脚穿李宁顶级竞速跑鞋。')
    add_normal_text(doc, '【15镜分镜脚本】', bold=True)
    li_ning_shots = [
        ('镜头1 0-1s', '亮红色极简品牌背景，中国运动少女面部特写，眼神坚定直视镜头，身后悬浮闪烁金色3D立体"中国李宁"方印标识。'),
        ('镜头2 1-2s', '复古运动涂鸦天台场景，Crash Zoom极速后拉快切，运动少女极速冲刺跑酷，发丝带中国红拖曳彩影。'),
        ('镜头3 2-3s', '低角度仰拍抬镜，天台边缘腾空起跳完成360°空中侧空翻，脚部李宁跑鞋鞋底红色金色撞色设计特写。'),
        ('镜头4 3-4s', '极致慢动作+微环绕运镜，人物半空定格，巨大白色粗体"LI-NING"品牌英文与"一切皆有可能"中文标语动态穿梭画面。'),
        ('镜头5 4-5s', '正面定点锁焦轻微推镜，人物半空眼神凌厉蓄力挥拳，拳身缠绕金色电光粒子特效。'),
        ('镜头6 5-6s', '低角度跟拍腿部特写，人物空中翻腾后单腿强力下劈，脚部带金色光痕拖尾，空气被劈开产生波纹震荡。'),
        ('镜头7 6-7s（核心爆点）', '直面镜头极速冲刺怼脸运镜，李宁跑鞋鞋底强力踏破镜头，鞋底踏碎屏幕，荧光彩色玻璃碎片全方位爆裂飞溅。'),
        ('镜头8 7-8s', '碎片遮挡丝滑转场，人物单手撑地稳落地顺势向前利落滚翻，落地溅起中国红渐变彩烟。'),
        ('镜头9 8-9s', '慢动作侧面跟拍，人物从滚翻中低姿起身甩头扬发，发丝带红色流光粒子四散，脚部李宁跑鞋侧面品牌LOGO清晰可见。'),
        ('镜头10 9-10s', '低角度特写跟拍脚步，人物起身瞬间猛然蹬地发力，李宁跑鞋鞋底与地面强力摩擦产生金色火花四溅。'),
        ('镜头11 10-11s', '正面广角仰拍，人物以李宁跑鞋为支点高速旋转，鞋底在地面划出中国红+金色环形光轨，光轨升腾形成"中国李宁"方印图腾光效。'),
        ('镜头12 11-12s', '近景跟随运镜，人物收住旋转动作单脚脚尖点地稳住重心，转头对镜头自信微笑，背景铺满复古运动风格品牌艺术字。'),
        ('镜头13 12-13s', '特写慢推，人物直视镜头嘴唇微启清晰开口说出品牌广告语"一切皆有可能"，声画同步口型清晰可辨。'),
        ('镜头14 13-14s', '全景拉远，人物转身迈步向前奔跑，背后中国红渐变品牌背景展开，空中飘落金色品牌logo粒子。'),
        ('镜头15 14-15s', '静态定版，画面中心居中浮现高清李宁官方品牌LOGO（方印标识），LOGO下方浮现"一切皆有可能"品牌标语。'),
    ]
    for shot, desc in li_ning_shots:
        p = doc.add_paragraph()
        run = p.add_run(shot + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    doc.add_page_break()

    # 项目3：游戏宣传PV
    add_heading_styled(doc, '项目 3：游戏宣传PV视觉脚本（15s）', level=2)
    add_info_table(doc, [
        ('时长', '15 秒'),
        ('画幅', '16:9'),
        ('风格', '纯二维日系赛璐璐动画与高级Editorial MG动态视觉合成'),
        ('主色调', '深海蓝、钴蓝、青蓝、黑色、纯白高反差'),
        ('参考文件', '无'),
        ('结果文件', '无（纯提示词脚本）'),
    ])
    add_normal_text(doc, '【整体视觉体系】冷蓝视觉体系，人物极简硬边赛璐璐风格，大面积纯色剪影，阴影控制在一至两层。城市建筑高度平面化，融合瑞士平面设计、日系动画OP视觉、游戏UI界面。核心视觉元素：机械怀表、蓝色蝴蝶、圆形地图、玻璃碎片、白色轨道线。')
    add_normal_text(doc, '【角色设定】', bold=True)
    add_normal_text(doc, '女主：黑色长发年轻女性，深蓝色长款制服外套、黑色短靴、简洁战斗服，手持透明蓝色玻璃碎片状短刃，表情冷静眼神坚定。')
    add_normal_text(doc, '反派：白色短发男性，黑色高级制服，透明单片眼镜，气质冷静理性，手中控制漂浮机械圆环，操控城市规则。')
    add_normal_text(doc, '【分镜时间线】', bold=True)
    game_timeline = [
        ('0-3秒', '纯白背景，画面中央出现极细蓝色水平线缓慢移动，线条两侧浮现不可识别数字、地图坐标、机械刻度。水平线突然折叠成巨大透明机械怀表边缘，怀表内部为平面化蓝色城市地图，地图中心出现女主黑色剪影。'),
        ('3-6秒', '镜头进入城市地图，城市为杂志版面结构，白色建筑线稿从地图中滑出。女主站在城市中央抬起透明短刃，刀刃反射蓝色圆环，圆环扩大覆盖整个画面变成UI界面。一次黑白反相，一次印刷网点扩散，一次页面翻折，城市重新排列。'),
        ('6-9秒', '女主眼睛超近特写，瞳孔中出现旋转机械圆环，圆环扩大变成城市中央巨大时间装置，时间刻度裂开，裂纹匹配成为透明短刃纹理。女主挥动短刃，刀光为白色裁切线，裁开地图、城市、UI界面。'),
        ('9-12秒', '高速视觉蒙太奇。蓝色蝴蝶从裂开页面飞出，蝴蝶翅膀展开变成两张巨大杂志页面，左侧女主剪影，右侧反派剪影，中间为巨大蓝色圆环，两人隔圆环对视，圆环旋转变成反派手中机械装置。'),
        ('12-15秒', '反派空间，深蓝背景、黑色几何阴影、漂浮圆环、少量红色机械核心。反派轻触圆环，内部倒映女主握刀剪影，红色核心逐渐扩大变成最终视觉中心。所有元素停止退出，仅留女主黑色剪影、蓝色眼睛、透明短刃。纯白裁切线从画面中央划过，所有元素重新组合成原创游戏标题。'),
    ]
    for t, desc in game_timeline:
        p = doc.add_paragraph()
        run = p.add_run(t + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    doc.add_page_break()

    # ========== 第二部分：单图生视频 ==========
    add_heading_styled(doc, '四、单图生视频（single 模式）', level=1)
    add_normal_text(doc, '每张参考图独立生成一段视频，mode=single，上传1张参考图即可。', size=10)

    # 项目4：参考图1 - 古风少女
    add_heading_styled(doc, '项目 4：古风少女舞剑（参考图1 → 结果1）', level=2)
    add_info_table(doc, [
        ('生成模式', 'single（单图生视频）'),
        ('时长', '10 秒'),
        ('画幅', '自适应画布'),
        ('参考图', '参考图1.png'),
        ('结果视频', '结果1.mp4'),
    ])
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图1.png"), "参考图1：古风少女舞剑")
    add_file_link(doc, '结果视频', os.path.join(RESULT_DIR, "结果1.mp4"))
    add_normal_text(doc, '【分镜时间线】', bold=True)
    sword_timeline = [
        ('00–02s', '古风少女立于中式庭院中央，握剑下压蓄力，眼神凌厉，发丝轻纱随风飘动；瞬间高速拔剑起势，剑锋拖出银白色残影，原地旋身连续舞剑，镜头环绕推近。'),
        ('02–04s', '少女突进施展出连贯剑招，横斩、上挑、反手挥剑，腾空360°旋身挥刃，蓝白色半透明剑气弧光浮现，剑锋撕裂空气产生气流扭曲。'),
        ('04–06s', '少女凌空连续翻转，剑锋交织成片剑光，剑气扩散震裂青石地砖，碎石落叶卷起旋风，低角度仰拍镜头拉升。'),
        ('06–08s', '少女落地借力冲刺，高速挥剑产生多重身体残影，无数剑光轨迹汇聚成剑气漩涡，狂风席卷庭院草木，体积光束穿透林间。'),
        ('08–10s', '腾空施展终结招式，举剑全身迸发蓝白色强光，巨型剑气劈落，冲击波炸裂地面，砖石尘土花瓣四散飞溅，镜头急速拉远；光效缓缓消散，少女持剑落地定格。'),
    ]
    for t, desc in sword_timeline:
        p = doc.add_paragraph()
        run = p.add_run(t + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    doc.add_page_break()

    # 项目5：参考图2 - 精华液
    add_heading_styled(doc, '项目 5：精华液产品广告（参考图2 → 结果2）', level=2)
    add_info_table(doc, [
        ('生成模式', 'single（单图生视频）'),
        ('时长', '10 秒'),
        ('画幅', '自适应画布'),
        ('参考图', '参考图2.png'),
        ('结果视频', '结果2.mp4'),
    ])
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图2.png"), "参考图2：透明方形玻璃瓶精华液")
    add_file_link(doc, '结果视频', os.path.join(RESULT_DIR, "结果2.mp4"))
    add_normal_text(doc, '【固定锚点】产品：透明方形玻璃瓶精华液，黑色滴管盖，瓶身标签为白底黑字+植物图案，瓶内液体呈淡绿色。场景：森林苔藓、小溪水面、绿色植物叶片、白色小花，自然柔和光线。')
    add_normal_text(doc, '【分镜脚本（五镜硬切）】', bold=True)
    serum_shots = [
        ('Shot 1 (0—2.50s)', '极浅景深大特写。一片带水珠的绿色叶片占据画面左侧，背景虚化为柔和光斑；一滴晶莹水珠在叶尖缓缓凝聚。'),
        ('Shot 2 (2.50—4.50s)', '切水滴下落镜头。水珠垂直落下，穿过几层虚化的绿叶，最终精准滴入画面中央的产品瓶中；滴入瞬间瓶内淡绿色液体泛起细微涟漪与柔和光芒。'),
        ('Shot 3 (3.50—6.50s)', '切产品中景。精华液瓶立于苔藓与小溪之间，周围植物微微拂动，水面倒映瓶身；镜头缓慢环绕产品45°，标签始终清晰可读。'),
        ('Shot 4 (6.50—8.50s)', '切文案动画。画面左侧出现英文文案"Nature"（黑色），右侧出现"Meets Science"（产品绿色），中间以产品瓶作为视觉分隔。'),
        ('Shot 5 (8.50—10.00s)', '硬切稳定落版。产品瓶居中静止，背景为柔和虚化森林，文案"Pure."以双色（"Pu"黑+"re."绿）出现在画面下方。'),
    ]
    for shot, desc in serum_shots:
        p = doc.add_paragraph()
        run = p.add_run(shot + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    add_normal_text(doc, '【视觉风格】苹果发布会式极简美学：高key自然光、大量留白、浅景深、低饱和度绿白配色。', size=10)

    doc.add_page_break()

    # 项目6：参考图3 - 滑板
    add_heading_styled(doc, '项目 6：滑板动作（参考图3）', level=2)
    add_info_table(doc, [
        ('生成模式', 'single（单图生视频）'),
        ('时长', '6 秒'),
        ('画幅', '自适应画布'),
        ('参考图', '参考图3.png'),
        ('结果视频', '未标注'),
    ])
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图3.png"), "参考图3：滑板腾空瞬间")
    add_normal_text(doc, '【分镜脚本】', bold=True)
    skate_shots = [
        ('Shot 1 (0–2s)', '承接图中腾空瞬间，完成落板、屈膝缓冲，滑下坡台进入平地。'),
        ('Shot 2 (2–4s)', '侧向跟拍行动路线，S形走位+pivot转板+长manual，沿涂鸦碗池底部加速冲坡。'),
        ('Shot 3 (4–6s)', '坡顶起跳做kickflip翻板，空中接板落地，逆光滑向落日收尾。'),
    ]
    for shot, desc in skate_shots:
        p = doc.add_paragraph()
        run = p.add_run(shot + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    # 项目7：参考图4 - FPS游戏
    add_heading_styled(doc, '项目 7：FPS游戏实机画面（参考图4 → 结果3）', level=2)
    add_info_table(doc, [
        ('生成模式', 'single（单图生视频）'),
        ('时长', '10 秒'),
        ('画幅', '自适应画布'),
        ('参考图', '参考图4.png'),
        ('结果视频', '结果3.mp4'),
    ])
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图4.png"), "参考图4：现代战争FPS游戏画面")
    add_file_link(doc, '结果视频', os.path.join(RESULT_DIR, "结果3.mp4"))
    add_normal_text(doc, '【镜头】第一人称视角·眼平高度·手持游戏镜头。画面模拟玩家正在操作一款现代战争FPS游戏，双手持突击步枪在军事基地外围缓慢推进。玩家沿着掩体旁的道路向前移动，准星扫过前方通道，短暂停顿后向远处目标点开火几发，随后继续向前压进。')
    add_normal_text(doc, '【光线】现代军事基地的冷色自然光与烟雾火光交织，画面写实清晰，金属枪械和战场尘雾有3A游戏质感。')
    add_normal_text(doc, '【运镜】镜头随玩家移动产生轻微手持晃动，先缓慢前进，再小幅左右观察，开火时有轻微后坐力抖动，最后继续稳定向前推进。')

    doc.add_page_break()

    # ========== 第三部分：首尾帧生视频 ==========
    add_heading_styled(doc, '五、首尾帧生视频（first_last 模式）', level=1)
    add_normal_text(doc, '上传首帧和尾帧两张参考图，视频从首帧平滑过渡到尾帧。mode=first_last。', size=10)

    # 项目8：竹林女武士
    add_heading_styled(doc, '项目 8：竹林女武士动态短片（参考图5+6 → 结果4）', level=2)
    add_info_table(doc, [
        ('生成模式', 'first_last（首尾帧生视频）'),
        ('时长', '9 秒'),
        ('首帧', '参考图5.png（0.00秒）'),
        ('尾帧', '参考图6.png（9.00秒）'),
        ('结果视频', '结果4.mp4'),
    ])
    add_normal_text(doc, '【首帧参考图】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图5.png"), "参考图5（首帧）：月夜竹林少女闭目调息")
    add_normal_text(doc, '【尾帧参考图】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图6.png"), "参考图6（尾帧）：双剑战斗姿态")
    add_file_link(doc, '结果视频', os.path.join(RESULT_DIR, "结果4.mp4"))
    add_normal_text(doc, '【综合描述】日系动画风格短片，月夜竹林场景，黑发少女武士。少女由静心闭目调息姿态开始，缓缓睁眼，双手握刀，拔刀出鞘，连续完成横斩、回身斩、斜劈、停摆等挥剑动作，最终进入双剑战斗姿态。')
    add_normal_text(doc, '【旁白台词】', bold=True)
    add_normal_text(doc, 'S1（清冷少女声线）：「静心敛气，静待契机。」→「一念起锋，拔刀相向。」')
    add_normal_text(doc, '【灯光】清冷月夜月光，圆月逆光，蓝调夜色氛围，竹林薄雾柔光，明暗层次柔和，动漫赛璐璐光影。', size=10)
    add_normal_text(doc, '【音景】静谧夜晚竹林环境底噪；微风沙沙声；拔刀阶段衣物摩擦声、刀刃出鞘清脆金属摩擦声；连续挥剑阶段风声、破空声、刀锋掠过高频咻咻声。', size=10)
    add_normal_text(doc, '【音乐】和风纯音乐，前期舒缓空灵尺八旋律；拔刀阶段节奏逐步加快，鼓点加重，加入太鼓与弦乐；结尾激昂利落。', size=10)

    doc.add_page_break()

    # 项目9：西柚气泡饮品（三版本）
    add_heading_styled(doc, '项目 9：西柚气泡饮品宣传片（参考图7+8 → 结果5 三版本）', level=2)
    add_info_table(doc, [
        ('生成模式', 'first_last（首尾帧生视频）'),
        ('时长', '8 秒'),
        ('首帧', '参考图7.png（0.00秒，2D线稿）'),
        ('尾帧', '参考图8.png（8.00秒，成品实景）'),
        ('结果视频', '结果5-1.mp4 / 结果5-2.mp4 / 结果5-3.mp4'),
    ])
    add_normal_text(doc, '【首帧参考图】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图7.jpg"), "参考图7（首帧）：2D白色线条线稿空易拉罐")
    add_normal_text(doc, '【尾帧参考图】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图8.jpg"), "参考图8（尾帧）：完整西柚气泡罐装饮品实景")

    add_normal_text(doc, '【三个版本结果视频】', bold=True)
    add_file_link(doc, '版本1（初版）', os.path.join(RESULT_DIR, "结果5-1.mp4"))
    add_file_link(doc, '版本2（中间版）', os.path.join(RESULT_DIR, "结果5-2.mp4"))
    add_file_link(doc, '版本3（定稿推荐）', os.path.join(RESULT_DIR, "结果5-3.mp4"))

    add_normal_text(doc, '【三个版本核心差异】', bold=True)
    diff_table = doc.add_table(rows=4, cols=3)
    diff_table.style = 'Light Grid Accent 1'
    diff_headers = ['版本', '过渡逻辑', '特点']
    for i, h in enumerate(diff_headers):
        cell = diff_table.cell(0, i)
        cell.text = h
        set_cell_background(cell, '4472C4')
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.font.color.rgb = RGBColor(255, 255, 255)
                run.bold = True
    diffs = [
        ('版本1（初版）', '2D线稿直接上色生长成成品罐', '不存在挤压西柚、倾倒果汁环节；冰块果肉直接凭空浮现'),
        ('版本2（中间版）', '线稿实体化→挤压西柚果汁灌满→直接切换成品罐', '有果汁填充环节，但灌满后直接切换，极易画面跳变'),
        ('版本3（定稿推荐）', '线稿实体化→挤压西柚果汁灌满→由内向外浸染渐变成品', '全程柔和连续渐变，杜绝物体瞬间替换，无画面断层'),
    ]
    for i, row in enumerate(diffs, 1):
        for j, val in enumerate(row):
            cell = diff_table.cell(i, j)
            cell.text = val
    doc.add_paragraph()

    add_normal_text(doc, '【旁白台词】', bold=True)
    add_normal_text(doc, 'S1（清爽温柔青年女声）：「一缕果香，酝酿夏日灵感」→「果香入杯，气泡醒来」→「西柚气泡，解锁清爽一夏」')
    add_normal_text(doc, '【灯光】户外柔和正午自然光，通透夏日日光，草地带有自然斑驳树影。', size=10)
    add_normal_text(doc, '【音乐】清新灵动的吉他轻音乐，节奏舒缓轻快，旋律充满夏日气息。', size=10)

    doc.add_page_break()

    # ========== 第四部分：全能参考 ==========
    add_heading_styled(doc, '六、全能参考（universal 模式）', level=1)
    add_normal_text(doc, 'mode=universal，支持多图+音频+视频组合参考。本项目使用3张参考图+2个参考音频。', size=10)

    # 项目10：医院诊室
    add_heading_styled(doc, '项目 10：医院诊室剧情短片（参考图9/10/11 + 音频1/2 → 结果6）', level=2)
    add_info_table(doc, [
        ('生成模式', 'universal（全能参考）'),
        ('时长', '15 秒'),
        ('参考图', '参考图9.png（女医生）、参考图10.png（男患者）、参考图11.png（诊室）'),
        ('参考音频', '参考音频1.mp3、参考音频2.mp3'),
        ('结果视频', '结果6.mp4'),
    ])

    add_normal_text(doc, '【参考图9：女医生】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图9.jpg"), "参考图9：女医生主体")
    add_normal_text(doc, '【参考图10：男患者】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图10.jpg"), "参考图10：年轻男患者主体")
    add_normal_text(doc, '【参考图11：诊室场景】', bold=True)
    add_image_with_caption(doc, os.path.join(BASE_DIR, "参考图11.jpg"), "参考图11：医院门诊诊室场景")

    add_normal_text(doc, '【参考音频】', bold=True)
    add_file_link(doc, '参考音频1', os.path.join(BASE_DIR, "参考音频1.mp3"))
    add_file_link(doc, '参考音频2', os.path.join(BASE_DIR, "参考音频2.mp3"))

    add_file_link(doc, '结果视频', os.path.join(RESULT_DIR, "结果6.mp4"))

    add_normal_text(doc, '【主体定义】', bold=True)
    add_normal_text(doc, '主体1（女医生）：深色头发在脑后整齐挽成发髻，身穿白色医生外套，内搭绿色手术服，脖子上挂着听诊器。')
    add_normal_text(doc, '主体2（男患者）：黑色短发，身穿纯蓝色T恤和黑色长裤。')
    add_normal_text(doc, '主体3（诊室）：米色墙面，配有电脑显示器的办公桌，医学海报，带百叶帘的窗户以及椅子。')

    add_normal_text(doc, '【分镜脚本】', bold=True)
    hospital_shots = [
        ('镜头1 (00:00-00:04, 4秒)', '全景，诊室。女医生坐办公桌前低头翻病历，全程沉默无台词。男患者坐对面双手抠膝盖，表情紧张，全程沉默无台词。仅纸张翻动声。'),
        ('镜头2 (00:04-00:09, 5秒)', '切女医生中近景。她抬眼，语气故意轻快说出台词，说完笑着把病历往桌上一放。台词："指标全好，你没事——别一副要立遗嘱的表情。"'),
        ('镜头3 (00:09-00:15, 6秒)', '切男患者中近景。他先愣住，然后整个人瘫进椅子里长舒一口气，咧嘴笑出声音说出台词，镜头微微推进拍他的傻笑。台词："吓死我了医生！我连朋友圈遗言都写好了……"'),
    ]
    for shot, desc in hospital_shots:
        p = doc.add_paragraph()
        run = p.add_run(shot + "：")
        run.bold = True
        run.font.name = '宋体'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        run2 = p.add_run(desc)
        run2.font.name = '宋体'
        run2._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')

    add_normal_text(doc, '【整体风格】实拍风格，写实电影叙事，室内自然光。全片无字幕。', size=10)
    add_normal_text(doc, '【音景】镜头1纸张翻动声；镜头2病历放桌面的轻响加笑声；镜头3两人的笑声；全程室内安静底噪。无背景音乐。', size=10)

    doc.add_page_break()

    # ========== 附录：文件清单 ==========
    add_heading_styled(doc, '七、附录：完整文件清单', level=1)

    add_normal_text(doc, '【参考图片】', bold=True)
    for i in range(1, 12):
        ext = 'png' if i <= 6 else 'jpg'
        fpath = os.path.join(BASE_DIR, f"参考图{i}.{ext}")
        add_file_link(doc, f'参考图{i}', fpath)

    doc.add_paragraph()
    add_normal_text(doc, '【参考音频】', bold=True)
    for i in range(1, 3):
        fpath = os.path.join(BASE_DIR, f"参考音频{i}.mp3")
        add_file_link(doc, f'参考音频{i}', fpath)

    doc.add_paragraph()
    add_normal_text(doc, '【结果视频】', bold=True)
    result_files = ['结果1.mp4', '结果2.mp4', '结果3.mp4', '结果4.mp4',
                    '结果5-1.mp4', '结果5-2.mp4', '结果5-3.mp4', '结果6.mp4']
    for rf in result_files:
        add_file_link(doc, rf.replace('.mp4', ''), os.path.join(RESULT_DIR, rf))

    doc.add_paragraph()
    add_normal_text(doc, '【接口说明】', bold=True)
    add_file_link(doc, '接口说明文档', os.path.join(BASE_DIR, "接口说明.txt"))
    add_normal_text(doc, '接口路径：POST /img2video，默认端口 8888 / 8890，底层模型 MiniMax H3。', size=10)

    # 保存
    doc.save(OUTPUT_FILE)
    print(f"Word文档已生成：{OUTPUT_FILE}")
    print(f"文件大小：{os.path.getsize(OUTPUT_FILE) / 1024 / 1024:.2f} MB")


if __name__ == '__main__':
    main()
