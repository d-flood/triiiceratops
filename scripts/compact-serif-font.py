# /// script
# dependencies = ["fonttools[woff]==4.69.1"]
# ///
from sys import argv

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont


path = argv[1]
with TTFont(path, recalcTimestamp=False, lazy=False) as original:
    font = instantiateVariableFont(original, {"opsz": 20})

# Preserve the copyright and trademark notices while renaming the derivative.
for record in font["name"].names:
    if record.nameID in (0, 7):
        continue
    name = record.toUnicode()
    renamed = (
        name.replace("Source Serif 4 Variable", "Triiiceratops Serif")
        .replace("SourceSerif4Variable", "TriiiceratopsSerif")
        .replace("SourceSerif4", "TriiiceratopsSerif")
        .replace("ADBO;TriiiceratopsSerif", "TriiiceratopsSerif")
    )
    if renamed != name:
        record.string = renamed

font.save(path)
