# Published encoding fixtures

The JSON definitions and conformance vectors are published encoding files from
[HeroicLands/fonts](https://git.pupluppy.internal/HeroicLands/fonts), commit
`90398d78194dd500140a54826c29ae1e440c513a`. Their source-byte hashes are in
`SOURCE-SHA256SUMS`; fixture layout follows the package formatter. The files
carry the accompanying SIL Open Font License in [LICENSE](LICENSE).

The engine-contract canto cases in `vectors.json` use the current `***` source
and decode the canto control to `***` followed by an LF newline, so subsequent
text remains on a separate line when encoded again. Those expected readings
follow the engine contract; `SOURCE-SHA256SUMS` records the original captured
source bytes. The row-program fixture states `roundTrip: none` where its outputs have aliases;
these internal fixtures do not declare language sound inventories.

The conformance test copies each definition alone to an empty directory. Its
compiler receives only the parsed file, and cannot read a standard, codage,
character-name table or other external resource.
