"""Draw editable, low-detail pixel assets for the wardrobe concept preview.

The wardrobe composition and palette follow pages 6–7 of
docs/references/A4 - 2 (8)_merged.pdf. Run this script after changing an asset.
"""

from pathlib import Path


OUT = Path(__file__).resolve().parents[1] / "public" / "assets" / "wardrobe"
OUT.mkdir(parents=True, exist_ok=True)


def save(name: str, width: int, height: int, body: str) -> None:
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" shape-rendering="crispEdges">'
        f'{body}</svg>\n',
        encoding="utf-8",
    )


# The fixed background has no labels, coats, or interface baked into it.
save("room.svg", 764, 423, """
<rect width="764" height="423" fill="#44364d"/>
<path d="M0 302H764V423H0Z" fill="#302638"/>
<path d="M0 303H764V307H0ZM0 312H764V314H0ZM0 347H764V349H0ZM0 386H764V388H0Z" fill="#49394f"/>
<path d="M0 312H764V313H0ZM0 349H764V350H0Z" fill="#5a455d"/>
<path d="M37 103H714V113H37Z" fill="#a77d93"/>
<path d="M37 103H714V106H37Z" fill="#c599aa"/>
<path d="M37 113H714V117H37Z" fill="#76566e"/>
<path d="M112 114H116V141H112ZM236 114H240V141H236ZM360 114H364V141H360ZM484 114H488V141H484ZM608 114H612V141H608Z" fill="#b58ba0"/>
<path d="M116 117H119V141H116ZM240 117H243V141H240ZM364 117H367V141H364ZM488 117H491V141H488ZM612 117H615V141H612Z" fill="#5e465e"/>
""")


# All five coats use this same silhouette; no answer is exposed by the art.
save("coat.svg", 96, 156, """
<path d="M41 0H53V4H61V8H69V15H74V34H77V57H81V76H85V95H89V115H78V111H75V151H21V111H18V115H7V105H11V87H15V68H18V48H21V27H26V15H32V8H41Z" fill="#252332"/>
<path d="M41 0H53V4H61V8H64V12H56V17H52V36H49V151H46V36H43V17H39V12H32V8H41Z" fill="#302a3b"/>
<path d="M25 25H29V83H27V106H22V105H23V69H25ZM66 25H70V69H72V105H67V83H66Z" fill="#302a3b"/>
<path d="M45 10H48V143H45Z" fill="#6e586d"/>
<path d="M31 46H43V48H31ZM31 74H43V76H31ZM31 102H43V104H31ZM53 46H65V48H53ZM53 74H65V76H53ZM53 102H65V104H53Z" fill="#5e4d61"/>
<path d="M52 96H65V101H52Z" fill="#b2879f"/>
<path d="M21 111H29V149H21ZM67 111H75V149H67Z" fill="#292535"/>
""")


save("passing-student.svg", 120, 280, """
<path d="M43 9H75V16H82V48H76V60H44V52H38V18H43Z" fill="#211c2b"/>
<path d="M46 9H71V15H78V23H39V16H46Z" fill="#392e3e"/>
<path d="M48 60H73V72H84V79H96V91H101V153H93V173H84V149H78V180H72V211H65V260H56V224H50V184H42V150H36V175H27V155H20V96H26V84H37V75H48Z" fill="#241f30"/>
<path d="M35 83H42V161H35ZM78 79H84V159H78ZM50 105H69V109H50ZM57 183H64V258H57Z" fill="#4c3b50"/>
<path d="M27 94H34V133H27ZM87 94H94V130H87Z" fill="#3e3144"/>
<path d="M48 260H65V269H42V263H48ZM65 260H80V269H65Z" fill="#17131f"/>
""")


def avatar(name: str, skin: str, hair: str, top: str, hair_style: str, detail: str = "") -> None:
    styles = {
        "fringe": '<path d="M16 11H48V17H54V27H46V20H37V24H29V19H19V27H12V18H16Z" fill="{hair}"/>',
        "crop": '<path d="M18 10H46V14H52V24H47V19H17V25H12V17H18Z" fill="{hair}"/>',
        "long": '<path d="M17 10H46V15H52V45H46V23H18V45H12V18H17Z" fill="{hair}"/>',
        "curly": '<path d="M17 9H25V12H31V9H40V12H48V17H53V26H47V22H17V26H11V17H17Z" fill="{hair}"/>',
        "side": '<path d="M15 12H46V16H52V35H46V20H33V24H17V30H12V19H15Z" fill="{hair}"/>',
    }
    hair_path = styles[hair_style].replace("{hair}", hair)
    save(name, 64, 64, f"""
    <rect width="64" height="64" fill="#dacdd6"/>
    <path d="M0 55H64V64H0Z" fill="#9d7f9b"/>
    <path d="M7 64V54H13V49H22V46H42V49H51V54H57V64Z" fill="{top}"/>
    <path d="M25 42H39V49H25Z" fill="{skin}"/>
    <path d="M18 20H46V34H43V42H38V46H26V42H21V34H18Z" fill="{skin}"/>
    {hair_path}
    <path d="M23 31H27V33H23ZM37 31H41V33H37Z" fill="#282332"/>
    <path d="M29 40H35V41H29Z" fill="#7f4e62"/>
    {detail}
    """)


avatar("avatar-asya.svg", "#e4b393", "#292632", "#4e425f", "fringe", '<path d="M10 55H21V58H10ZM43 55H54V58H43Z" fill="#dfc0ae"/>')
avatar("avatar-borya.svg", "#c99476", "#4b3540", "#65707a", "crop", '<path d="M17 36H21V38H17ZM43 36H47V38H43Z" fill="#8c5c58"/>')
avatar("avatar-vika.svg", "#d2a27e", "#4c2b39", "#60465f", "long", '<path d="M13 44H18V49H13ZM46 44H51V49H46Z" fill="#4c2b39"/>')
avatar("avatar-danya.svg", "#e0ad8e", "#382d3d", "#424a5d", "curly", '<path d="M7 56H14V64H7ZM50 56H57V64H50Z" fill="#a87b92"/>')
avatar("avatar-eva.svg", "#b9846d", "#312a34", "#736174", "side", '<path d="M14 37H18V43H14Z" fill="#312a34"/>')


save("note-run.svg", 64, 64, """
<path d="M10 8H54V56H10Z" fill="#eee3d7"/>
<path d="M14 12H50V52H14Z" fill="#f9f4e8"/>
<path d="M20 20H42V24H20ZM20 29H47V32H20ZM20 37H37V40H20Z" fill="#6b5668"/>
<path d="M39 44H48V48H39Z" fill="#a77d93"/>
""")
save("note-rehearsal.svg", 64, 64, """
<path d="M10 8H54V56H10Z" fill="#eee3d7"/>
<path d="M14 12H50V52H14Z" fill="#f9f4e8"/>
<path d="M20 20H43V24H20ZM20 29H38V32H20ZM20 37H46V40H20Z" fill="#6b5668"/>
<path d="M20 44H30V48H20Z" fill="#a77d93"/>
""")
save("receipt-americano.svg", 64, 64, """
<path d="M14 6H50V58L45 54L41 58L36 54L32 58L27 54L23 58L18 54L14 58Z" fill="#f6f1e6"/>
<path d="M20 15H44V18H20ZM20 24H36V27H20ZM20 33H44V36H20ZM20 45H44V47H20Z" fill="#6b5668"/>
<path d="M38 24H44V27H38Z" fill="#c18f9e"/>
""")
save("receipt-latte.svg", 64, 64, """
<path d="M14 6H50V58L45 54L41 58L36 54L32 58L27 54L23 58L18 54L14 58Z" fill="#f6f1e6"/>
<path d="M20 15H44V18H20ZM20 24H33V27H20ZM20 33H44V36H20ZM20 45H44V47H20Z" fill="#6b5668"/>
<path d="M35 24H44V27H35Z" fill="#c18f9e"/>
""")
save("pin-music.svg", 64, 64, """
<path d="M18 8H46V12H52V18H56V46H52V52H46V56H18V52H12V46H8V18H12V12H18Z" fill="#a77d93"/>
<path d="M20 14H44V17H49V22H52V42H49V47H44V50H20V47H15V42H12V22H15V17H20Z" fill="#292535"/>
<path d="M21 26H43V40H21Z" fill="#d5b9c9"/>
<path d="M25 29H39V32H25ZM25 35H29V38H25ZM35 35H39V38H35Z" fill="#4d3e57"/>
<path d="M40 18H43V32H40ZM36 31H43V35H36Z" fill="#ebc5d5"/>
""")
save("pin-games.svg", 64, 64, """
<path d="M18 8H46V12H52V18H56V46H52V52H46V56H18V52H12V46H8V18H12V12H18Z" fill="#a77d93"/>
<path d="M20 14H44V17H49V22H52V42H49V47H44V50H20V47H15V42H12V22H15V17H20Z" fill="#292535"/>
<path d="M22 22H42V42H22Z" fill="#d5b9c9"/>
<path d="M27 27H30V30H27ZM35 27H38V30H35ZM31 31H34V34H31ZM27 35H30V38H27ZM35 35H38V38H35Z" fill="#4d3e57"/>
""")


print(f"Wrote {len(list(OUT.glob('*.svg')))} SVG assets to {OUT}")
