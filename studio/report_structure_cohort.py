"""Summarize only the recorded first-pass rows, corrections and matched-frame observations."""
import argparse
import json
from pathlib import Path

def compact(d):return f"{d['correct']}/{d['wrong']}/{d['abstained']}"
def percent(part,whole):return f"{100*part/whole:.1f}%" if whole else '无有效分母'
def table(head,rows):return '\n'.join(['|'+'|'.join(head)+'|','|'+'|'.join(['---']*len(head))+'|',*['|'+'|'.join(map(str,row))+'|' for row in rows]])

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('results',type=Path);args=ap.parse_args()
    folder=args.results;summary=json.loads((folder/'summary.json').read_bytes());case=summary['registered'];assert case==summary['exercised']
    rows={id:json.loads((folder/id/'result.json').read_bytes()) for id in case}
    labels=['源标签','细标签＋SVG','材质票＋SVG','匿名几何','纯 RGB'];modes=['sourceLabels','fineNative','consensusNative','anonymousGeometry','rgbAlone']
    body=['# 五作者首次试验结果',
          '在冻结提交 `1429cfadced7617009ad37c6871dba27c4860008` 的独立副本上执行。五幅角色分别有 57、67、57、65、60 个可见材质参考点。以下各格依次列出正确、错误和拒判的原始数量。',
          table(['原作者',*labels],[[name,*[compact(rows[name]['methods'][mode]) for mode in modes]] for name in case])]
    means=summary['equalAuthorMean']
    body.append(table(['证据条件','逐作者等权正确率','等权错判率','等权拒判率'],[[l,*[percent(means[k][f],1) for f in ['correct','wrong','abstained']]] for l,k in zip(labels,modes)]))
    body.append('每位作者权重相同。细标签、材质票和匿名覆盖图按真实 SVG 绘图投票，纯 RGB 分支在其重新生成的区域上投票。背景没有可编辑对象时，源绘图分支将相应点记为拒判。五种输入均保留其失败点。')
    body.append('## 事前局部确认')
    local=[]
    for name,r in rows.items():
        a=r['localReview'];before=a['before']['outsideConfirmedObjects'];after=a['after']['outsideConfirmedObjects'];full=a['after']['all']
        local.append([name,len(a['seeds']),full['points']-after['points'],compact(before),compact(after),compact(full)])
    body.append(table(['作者','确认对象数','剔除的点','其余点纠正前','其余点纠正后','纠正后全体点'],local))
    rate=lambda key:sum(row['localReview']['after']['outsideConfirmedObjects'][key]/row['localReview']['after']['outsideConfirmedObjects']['points'] for row in rows.values())/len(rows)
    body.append(f"剔除直接确认的源对象后，角色等权正确率为 {percent(rate('correct'),1)}，错判率为 {percent(rate('wrong'),1)}。原画判读和 UI 操作者为 Codex，没有真实画师工时。")
    body.append('## 遮挡和动作')
    motion=[]
    for name,r in rows.items():
        j=r['junctions'];m=r['motion'];matched=m['bindings']['C']['sameAsManual'];bound=m['bindings']['C']['bindingApplied']
        maxdiff=max(v['C']['roiPixelsGT8'] for v in m['frames']);roi=m['roiPixels'];area=(roi[2]-roi[0])*(roi[3]-roi[1])
        selection='与 B 同件' if matched else ('不同绘图件' if bound else '无可绑候选')
        motion.append([name,f"{j['matched']}/{j['registered']}",f"{j['correctInDisks']}/{j['predictionsInRegisteredDisks']}",r['hairContinuations'],
            selection,percent(maxdiff,area),f'[极限对照]({name}/motion.png) · [循环]({name}/replay.mp4)'])
    body.append(table(['作者','正确找回的遮挡','已支持的局部预测中正确项','推测跨件续发','C 自动绑定','相对 B 的最大 ROI 错位面积','回放'],motion))
    support=sum(r['junctions']['predictionsInRegisteredDisks'] for r in rows.values());correct=sum(r['junctions']['correctInDisks'] for r in rows.values())
    found=sum(r['junctions']['matched'] for r in rows.values());all_edges=sum(r['junctions']['registered'] for r in rows.values())
    body.append(f'固定接触区域内支持预测的精确率为 {percent(correct,support)}，已标关系的召回率为 {percent(found,all_edges)}。区域外结果没有穷尽真值。回放中的 B 是观察原作后手工指定的单个绘图件和轴。C 选择相同件仍可能采用不同的转轴。ROI 错位描述相对 B 的运动差异，隐藏补画真值和全角色成品质量需要其他证据。')
    body.append('每个作者目录中 `result.json` 保留五种条件的全部点位、类别、源件 ID、拒判、混淆表、纠正记录及各帧计数。视频按 A/B/C 原顺序并排。所有实际生成的 B 项以及 A/C 未找到候选时仍保留的静止工程，均随包保存。[三条件可编辑工程](editable-projects.zip) · [回放复核](media.json) · [原始汇总](summary.json) · [预登记与署名](../README.md)')
    (folder/'README.md').write_text('\n\n'.join(body)+'\n',encoding='utf8',newline='\n')

if __name__=='__main__':main()
