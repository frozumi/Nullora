"""Pixel and geometry audit of two static route sweeps (inert fixtures only).

Run preview-personalization-independent.py against each sealed source with
identical preferences, then compare-route-frames.py BEFORE AFTER --output OUT.
No real user screenshot or executable is read or started. There is no
threshold acceptance shortcut: every changed image is included in a contact
sheet and the JSON reports exact changed pixels, deltas and geometry.
"""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw


def compare(before, after, output):
    output.mkdir(parents=True, exist_ok=False)
    paths = sorted(before.glob("*.png"))
    assert len(paths) == 60, f"Expected complete 60-route reference; got {len(paths)}"
    assert {p.name for p in paths} == {p.name for p in after.glob("*.png")}
    geometry = []
    for path in (before, after):
        data = json.loads((path/"route-metrics.json").read_text(encoding="utf-8"))
        assert not data["errors"] and len(data["rows"]) == 60
        assert all(not r["fails"] for r in data["rows"])
        geometry.append({(r["scenario"],r["route"]): r["measures"] for r in data["rows"]})
    assert geometry[0].keys() == geometry[1].keys()
    records = []
    # Always retain full-resolution delta PNGs and contact sheets, even if a
    # small change would be hidden in a percentage figure.
    tile_w,tile_h = 300,232
    for group in range(0, len(paths), 10):
        sheet = Image.new("RGB", (3*tile_w, 10*tile_h), "#dadada")
        draw = ImageDraw.Draw(sheet)
        for index, old_path in enumerate(paths[group:group+10]):
            new_path=after/old_path.name
            with Image.open(old_path) as oi, Image.open(new_path) as ni:
                old,new=oi.convert("RGB"),ni.convert("RGB")
            assert old.size==new.size, old_path.name
            delta=ImageChops.difference(old,new)
            peak=ImageChops.lighter(ImageChops.lighter(*delta.split()[:2]),delta.split()[2])
            histogram=peak.histogram()
            changed=old.width*old.height-histogram[0]
            over2=sum(histogram[3:])
            mean=sum(i*n for i,n in enumerate(histogram))/(old.width*old.height)
            amplified=peak.point(lambda v:min(255,v*5)).convert("RGB")
            if changed:
                amplified.save(output/(old_path.stem+"-delta.png"))
            scenario,route=old_path.stem.rsplit("-",1)
            prev,next_=geometry[0][scenario,route],geometry[1][scenario,route]
            nav=max(abs(u-v) for n in prev["nav"] for u,v in zip(n["box"],next(m["box"] for m in next_["nav"] if m["id"]==n["id"])))
            home=max((abs(u-v) for n in prev["home"] for u,v in zip(n["box"],next(m["box"] for m in next_["home"] if m["id"]==n["id"]))),default=0)
            records.append({"file":old_path.name,"size":list(old.size),"changed":changed,"changedOver2":over2,"maxChannelMean":mean,"deltaBounds":peak.getbbox(),"navBoxMaxDelta":round(nav,3),"homeActionBoxMaxDelta":round(home,3),"pageX":next_["pageX"],"pageY":next_["pageY"]})
            for col,img,label in [(0,old,"Beta 3"),(1,new,"Candidate"),(2,amplified,"5x pixel delta")]:
                shown=img.copy();shown.thumbnail((tile_w-8,tile_h-40),Image.Resampling.LANCZOS)
                x=col*tile_w+(tile_w-shown.width)//2;y=index*tile_h+34
                sheet.paste(shown,(x,y))
                draw.text((col*tile_w+4,index*tile_h+2),f"{label} | {route} | {changed:,} px",fill="black")
                draw.text((col*tile_w+4,index*tile_h+18),scenario,fill="black")
        sheet.save(output/f"comparison-{group//10+1:02}.png")
    (output/"summary.json").write_text(json.dumps(records,indent=2),encoding="utf-8")
    print(f"Compared {len(records)} frames; {sum(r['changed']==0 for r in records)} identical; max nav box delta {max(r['navBoxMaxDelta'] for r in records):.3f}px; max home action delta {max(r['homeActionBoxMaxDelta'] for r in records):.3f}px")
    for row in sorted(records,key=lambda r:r['maxChannelMean'],reverse=True)[:12]:
        print(row['file'],row['changedOver2'],round(row['maxChannelMean'],3),row['deltaBounds'])

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before",type=Path)
    parser.add_argument("after",type=Path)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    compare(args.before,args.after,args.output)
