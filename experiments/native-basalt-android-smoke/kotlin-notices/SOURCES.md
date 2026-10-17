# Kotlin standard library redistribution

The cached org.jetbrains.kotlin:kotlin-stdlib:2.1.20 POM declares Apache License2.0
and links JetBrains/kotlin. The actual cached stdlib jar has no LICENSE/NOTICE
members. These three texts were fetched from the matching upstream v2.1.20 tag
using the connected GitHub read-only tool, not generated from memory:

- https://github.com/JetBrains/kotlin/blob/v2.1.20/license/LICENSE.txt
- https://github.com/JetBrains/kotlin/blob/v2.1.20/license/NOTICE.txt
- https://github.com/JetBrains/kotlin/blob/v2.1.20/license/COPYRIGHT.txt

The upstream NOTICE explicitly describes the compiler distribution; it is
included conservatively as original text, not relabeled a stdlib-only notice.
COPYRIGHT retains the Kotlin Programming Language contributor attribution.
The existing Kotlin stdlib classes are processed by D8 without source edits.
The exact cached artifact/POM and these text hashes are separate build inputs.
This does not qualify Android execution or certify unrelated native notices.
