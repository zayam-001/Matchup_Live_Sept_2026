// RANKD by Match Up: the tournament's own logo (drawn as outlines, so no font is needed on venue TVs)
// and the poster's artwork: diagonal light panels, a warm glow and the orange ribbon.
import React from 'react';

export const isRankd = (t?: { broadcastTheme?: string } | null) => t?.broadcastTheme === 'rankd';

export const RankdLogo = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
    <svg className={className} style={style} viewBox="357 80 660 224" fill="currentColor" role="img" aria-label="RANKD by Match Up" xmlns="http://www.w3.org/2000/svg">
        <path d="M424.4 210 400.7 164.8H400.5V210H361V84H419.7Q435 84 445.9 89.4Q456.7 94.9 462.2 104.2Q467.6 113.5 467.6 125.3Q467.6 137.9 460.6 147.7Q453.5 157.5 440.4 161.8L467.8 210ZM400.5 138.5H416.2Q421.9 138.5 424.7 135.9Q427.6 133.3 427.6 127.8Q427.6 122.8 424.6 119.9Q421.7 117.1 416.2 117.1H400.5ZM561.3 191H519.3L513.1 210H471.6L517.7 84H563.3L609.2 210H567.6ZM551.7 161.2 540.3 126.2 528.9 161.2ZM739.2 210H699.7L657.9 146.6V210H618.4V84H657.9L699.7 148.4V84H739.2ZM833.5 210 796.9 155.4V210H757.3V84H796.9V137L833 84H877.6L834.2 144.3L880.5 210ZM1010 146.6Q1010 164.6 1002 179Q994 193.4 979.1 201.7Q964.3 210 944.5 210H892V84H944.5Q964.3 84 979.1 92Q994 100 1002 114.3Q1010 128.5 1010 146.6ZM970 146.6Q970 133.1 962.1 125.8Q954.3 118.5 940.9 118.5H931.5V174.8H940.9Q954.3 174.8 962.1 167.5Q970 160.2 970 146.6Z" />
        <path d="M572.8 285.9Q572.8 289.6 570.9 292.6Q569.1 295.6 565.5 297.3Q561.9 299 557 299H540V250H556.5Q563.9 250 567.8 253.4Q571.7 256.9 571.7 262.3Q571.7 266.9 569.2 269.7Q566.8 272.6 562.9 273.7Q567.1 274.5 569.9 277.9Q572.8 281.3 572.8 285.9ZM544.9 271.7H556.3Q561.3 271.7 564 269.3Q566.7 267 566.7 262.8Q566.7 258.8 564 256.4Q561.3 254.1 556.1 254.1H544.9ZM567.9 285.4Q567.9 281 564.8 278.4Q561.7 275.7 556.4 275.7H544.9V294.9H556.6Q561.9 294.9 564.9 292.3Q567.9 289.8 567.9 285.4ZM617.5 250 601.8 279.9V299H596.9V279.9L581.1 250H586.6L599.4 275.4L612 250ZM698.3 250.6V299H693.4V260.4L676.1 299H672.6L655.3 260.5V299H650.4V250.6H655.6L674.3 292.6L693 250.6ZM741.1 287.4H718.8L714.5 299H709.3L727.2 250.6H732.7L750.6 299H745.4ZM739.6 283.3 729.9 256.8 720.3 283.3ZM790.3 250V254.1H776.7V299H771.8V254.1H758.2V250ZM823.1 249.4Q831.3 249.4 837.2 253.3Q843 257.2 845.7 264.3H840Q837.8 259.3 833.5 256.5Q829.2 253.7 823.1 253.7Q817.7 253.7 813.4 256.2Q809.1 258.8 806.7 263.5Q804.2 268.2 804.2 274.5Q804.2 280.7 806.7 285.4Q809.1 290.1 813.4 292.6Q817.7 295.1 823.1 295.1Q829.2 295.1 833.5 292.4Q837.8 289.6 840 284.7H845.7Q843 291.7 837.1 295.6Q831.3 299.4 823.1 299.4Q816.4 299.4 810.9 296.2Q805.5 293 802.3 287.4Q799.2 281.7 799.2 274.5Q799.2 267.2 802.3 261.5Q805.5 255.8 810.9 252.6Q816.4 249.4 823.1 249.4ZM895.1 250V299H890.2V276.1H863.6V299H858.7V250H863.6V272H890.2V250ZM936.8 250V280.8Q936.8 288.1 940.2 291.6Q943.7 295.1 949.7 295.1Q955.8 295.1 959.2 291.7Q962.6 288.2 962.6 280.8V250H967.5V280.8Q967.5 290.1 962.5 294.8Q957.6 299.5 949.7 299.5Q941.7 299.5 936.8 294.8Q931.8 290.1 931.8 280.8V250ZM996.5 278.1H986.6V299H981.7V250H996.5Q1004.7 250 1008.8 253.9Q1013 257.7 1013 264.1Q1013 270.4 1008.9 274.3Q1004.7 278.1 996.5 278.1ZM1008 264.1Q1008 259.2 1005.2 256.7Q1002.5 254.1 996.5 254.1H986.6V273.9H996.5Q1008 273.9 1008 264.1Z" />
    </svg>
);

export const RankdArt = ({ className }: { className?: string }) => (
    <svg className={className} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
            <linearGradient id="rankdPanel" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#8FB0FF" stopOpacity="0.30" />
                <stop offset="1" stopColor="#8FB0FF" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="rankdRibbon" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="#F7752F" />
                <stop offset="1" stopColor="#E9561F" />
            </linearGradient>
            <radialGradient id="rankdGlow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#F0652A" stopOpacity="0.62" />
                <stop offset="1" stopColor="#F0652A" stopOpacity="0" />
            </radialGradient>
        </defs>
        <path d="M330 0 H760 L430 900 H0 Z" fill="url(#rankdPanel)" />
        <path d="M1080 0 H1290 L960 900 H750 Z" fill="url(#rankdPanel)" opacity="0.55" />
        <ellipse cx="1600" cy="330" rx="520" ry="430" fill="url(#rankdGlow)" />
        <ellipse cx="0" cy="900" rx="420" ry="330" fill="url(#rankdGlow)" opacity="0.6" />
        <path className="rankd-ribbon-left" d="M-80 120 C 130 150, 110 420, 150 640 C 180 800, 90 900, 60 980" fill="none" stroke="url(#rankdRibbon)" strokeWidth="92" />
        <path d="M1690 400 C 1480 400, 1440 640, 1330 760 C 1230 870, 1080 860, 1010 990" fill="none" stroke="url(#rankdRibbon)" strokeWidth="92" />
    </svg>
);
