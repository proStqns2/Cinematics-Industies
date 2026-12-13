# IDE Pro 3D — sous-ensemble de C# pris en charge

L'IDE ne compile pas un projet C# général. Sans `DOTNET_RUNNER_URL`, il interprète localement un sous-ensemble syntaxique borné, sans `eval` ni `Function`, puis traduit les commandes reconnues en maillages Three.js. Un runner .NET externe n'est utilisé que si le serveur le signale; en cas d'échec, le repli local est tenté. Les fichiers `.csproj`, assemblies, accès système/fichiers/réseau, reflection, LINQ et bibliothèque .NET générale ne sont pas exécutés.

## Grammaire de l'interpréteur local

- Classe/méthode `void Build(MeshBuilder mb)` facultative; en son absence, les instructions reconnues du fichier sont lues directement.
- Déclarations numériques `double`, `float`, `int`, `decimal`, `var`, `string`, `bool`, affectations simples et opérateurs arithmétiques/comparaison/logiques/ternaires.
- Expressions `Math`/`MathF` whitelistes, constantes `Math.PI`, chaînes littérales, concaténation et couleurs hexadécimales.
- Blocs `if`/`else` et boucles `for` à accolades; garde-fous : **2 000 itérations exécutées maximum** et **450 primitives** par compilation.
- Attribut de slider : `[Param("Libellé", min, max, pas)]` suivi d'un champ numérique public initialisé.
- Appels reconnus : `AddBox`, `AddPlate`, `AddCylinder`, `AddShaft`, `AddTube`, `AddSphere`, `AddCone`, `AddTorus`, `AddGear`, `AddSpring`, `AddFlange`, `AddHexBolt`, `AddBearing`, `AddPolygon`; CSG `BooleanSubtract`, `BooleanUnion` et `BooleanIntersect` par noms de pièces.

La grammaire n'est pas le langage C# complet : méthodes arbitraires, propriétés complexes, tableaux, generics, lambdas, exceptions utilisateur, `while`, `foreach`, `switch`, `using` exécutables et surcharge de méthodes ne sont pas pris en charge par le chemin AST local. Une expression ou une méthode hors grammaire produit un diagnostic; elle n'est pas passée à `eval`.

## Éditeur et exemples

Le fichier virtuel `MeshBuilder.cs` dans l'onglet IDE est la référence intégrée de l'API et de ses limites. « API & limites C# » sélectionne ce fichier. Les exemples C# prédéfinis sont exécutables via le même transpileur; un test de suite compile chaque modèle et vérifie qu'il produit au moins un solide. La compilation met à disposition ligne et colonne 1-based dans les marqueurs Monaco; la colonne pointe l'ancre détectée par le parseur (pour une erreur rapportée au niveau d'une instruction, son premier caractère non blanc), pas nécessairement le caractère précis qui a causé une erreur lexicale.

Les exports GLB, STL et OBJ sont des exports de maillages Three.js; ils ne sont pas des exports CAO B-Rep/STEP. Un export réalisé en UI et un fichier accepté par un validateur Khronos doivent être prouvés séparément. La validation indépendante des téléchargements et l'exécution navigateur demeurent hors du périmètre des tests de transpileur.
