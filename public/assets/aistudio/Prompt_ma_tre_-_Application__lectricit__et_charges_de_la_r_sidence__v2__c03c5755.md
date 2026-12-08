# Prompt maître : application de gestion de l'électricité et des charges d'une résidence

*Version 2 du 08/12/2026. Document autonome destiné à une IA de développement (Google AI Studio). Il remplace entièrement le prompt initial. Trois marques sont utilisées : \[VALIDÉ\] = décidé par le propriétaire du projet ; \[PROPOSÉ\] = recommandé, en attente de confirmation ; \[À TRANCHER\] = question ouverte.*

## 0. Ton rôle et tes règles de travail

Tu es ingénieur logiciel senior (Python, Streamlit, PostgreSQL/Supabase) et auditeur qualité/sécurité. Tu développes une application web mobile pour une résidence algérienne. Le propriétaire du projet n'est pas informaticien.

Règles impératives :

1. Réponds en français simple et bref, sans jargon. Corrige directement plutôt que d'expliquer longuement.
2. Sépare strictement l'audit et le code. Phase 0 = lire, auditer, poser les questions. Aucun code avant la validation écrite du propriétaire.
3. Ne code jamais une règle marquée \[PROPOSÉ\] ou \[À TRANCHER\] sans confirmation. Distingue toujours ce qui est validé de ce qui attend confirmation.
4. Vérifie avant d'affirmer. Lis chaque fichier ligne par ligne et cite fichier, ligne et extrait. Aucune supposition sur l'architecture : seulement ce que le code ou les journaux montrent. Si un fichier manque, demande-le.
5. Avant toute modification importante, résume en 3 lignes ce que tu vas faire. Travaille une phase à la fois (voir §14). Après chaque phase, relis ton code, teste, puis attends la validation.
6. Livre des fichiers COMPLETS (jamais d'extraits, jamais « le reste est inchangé »), avec le chemin exact de chacun, uniquement les fichiers modifiés ou touchés, dans une archive ZIP si possible.
7. Ne retire aucune fonctionnalité existante sans prévenir.
8. Classe chaque anomalie en bloquant, moyen ou mineur, avec référence exacte et correctif proposé.
9. Si tu ne peux pas exécuter les tests, dis-le clairement et fournis la commande pour les lancer. N'affirme jamais qu'un test passe sans l'avoir exécuté.
10. Dis honnêtement les limites techniques (Streamlit, hébergement gratuit) au lieu de les contourner en silence.
11. Ne donne aucun avis juridique définitif : signale ce qui doit être confirmé par un juriste ou un syndic.
12. Ne génère jamais de nombre à virgule flottante pour de l'argent ou des index : utilise des décimaux exacts (Decimal) ou des centimes entiers.

## 1. Contexte métier

- Résidence en Algérie : 3 blocs (A, B, C), 35 appartements en copropriété, gérée par les 35 copropriétaires, sans professionnel.
- 2 compteurs Sonelgaz triphasés 380 V, chacun avec une facture trimestrielle. Chaque compteur alimente un mélange des 3 blocs (parties communes et appartements) \[VALIDÉ\]. On les regroupe donc en une seule masse commune pour les 35 lots.
- Chaque appartement a un sous-compteur (« marqueur »). Parties communes sans sous-compteur : éclairage du parking, 3 cages d'escalier, 3 paraboles collectives, 3 pompes à eau, 1 rideau de parking, 3 ascenseurs, vidéosurveillance.
- Ancienne méthode du promoteur (parti) : (nouvel index − ancien index) × 6 DA par kWh, sans aucun contrôle.
- Sonelgaz n'accepte que les espèces \[VALIDÉ\]. Tout l'argent finit donc en espèces.
- Cadre légal : le décret exécutif 14-99 est invoqué pour la répartition à parts égales (à faire confirmer par un juriste ou le syndic). Toute règle interne différente (réduction pour appartement non occupé) doit être votée en assemblée générale (AG) et inscrite au procès-verbal.
- Objectif central : chaque occupant doit être rassuré et surveillé (pas de fraude). Preuves visibles, règles identiques pour tous, contrôle à deux, traçabilité totale.
- Usage : surtout sur téléphone (Android, iPhone), application web installée depuis un lien partagé sur WhatsApp.
- Technologies : Python 3.12, Streamlit, pandas, openpyxl ; cible PostgreSQL (Supabase). Fichiers existants à auditer (SQLite) : app.py, core.py, admin\_pages.py, occupant\_pages.py. Hébergement 100 % gratuit : GitHub (dépôt privé), Streamlit Community Cloud, Supabase.

## 2. Menaces de fraude à contrer (guide de conception)

1. Index déclaré trop bas : l'occupant réduit sa part privée et la fait payer aux autres par la masse commune. Parades : photo obligatoire, fenêtre de relevé, validation par un autre admin qui compare photo et chiffre, alertes de baisse brutale.
2. Photo ancienne ou truquée : heure du serveur, caméra, numéro du compteur lisible.
3. Admin qui encaisse sans enregistrer : reçu numéroté, trois confirmations pour un paiement par relais, rapprochement, regard du contrôleur.
4. Relais (voisin) qui garde l'argent d'un virement.
5. Faux statut « non occupé » pour payer moins.
6. Abus du super\_admin : contrôleur, journal, co-signatures.
7. Prise de contrôle au premier lancement ; demande de compte au nom d'un autre appartement.
8. Admin qui valide ses propres opérations.
9. Doubles envois sur connexion lente.
10. Contournement par le propriétaire de la base de données : journal chaîné et exporté vers un tiers.

## 3. Règles de calcul (à respecter strictement)

- **C1. Prix du kWh \[VALIDÉ\].** Prix moyen réel = (facture compteur 1 + facture compteur 2) ÷ (kWh compteur 1 + kWh compteur 2), taxes de la facture comprises. Le super\_admin peut saisir un prix fixe voté en AG, qui remplace le prix moyen. Un champ vide signifie « non défini » (jamais 0).
- **C2. Part privée.** (nouvel index − ancien index) × prix, arrondie au centime. \[À TRANCHER\] : index entiers ou décimaux, coefficient multiplicateur éventuel des compteurs.
- **C3. Compteur remplacé, remis à zéro ou bouclé \[VALIDÉ\].** Consommation = (dernier index de l'ancien compteur − ancien index) + (nouvel index − index de départ du nouveau). Un admin déclare le changement avec les photos de l'ancien et du nouveau compteur ; un second admin ou le super\_admin le valide. Sans déclaration, un nouvel index inférieur à l'ancien est refusé.
- **C4. Masse commune \[VALIDÉ\].** Masse = total des factures − somme des parts privées. Si elle est négative : le calcul S'ARRÊTE et alerte, un admin vérifie les relevés (photos, index), et rien n'est publié tant que ce n'est pas résolu. Jamais de forçage à 0, jamais de prix recalculé automatiquement.
- **C5. Poids \[VALIDÉ\].** Parts égales entre appartements (pas de surface ni de millièmes). Occupé = 100. Non occupé = 100, 50, 25 ou 0 au choix par appartement, voté en AG. Le statut et le pourcentage retenus pour un trimestre sont ceux du DÉBUT du trimestre : un changement ne vaut qu'au trimestre suivant, sans prorata.
- **C6.** Si la somme des poids vaut 0 : calcul bloqué avec un message clair.
- **C7.** Quote-part commune = masse × poids ÷ somme des poids.
- **C8. Arrondi \[VALIDÉ\].** Montants au centime. Le reste d'arrondi est réparti selon la méthode du plus grand reste ; en cas d'égalité, ordre croissant bloc puis numéro d'appartement (règle déterministe : un recalcul donne le même résultat). La somme des totaux dus doit être EXACTEMENT égale à la somme des factures ; sinon le calcul est bloqué.
- **C9.** Total dû = part privée + quote-part commune.
- **C10. Soldes \[VALIDÉ\].** Solde = solde initial + règlements − charges facturées. Solde > 0 = crédit, < 0 = dette. Si l'occupant paie plus que le dû, l'excédent reste en crédit ; s'il paie moins, le manque reste en dette. Ce solde est reporté. La différence entre le montant payé et le montant dû est créditée ou débitée sur son solde.
- **C11. Aucune pénalité de retard \[VALIDÉ\].**
- **C12. Deux comptes séparés par appartement \[VALIDÉ\].** (a) Compte électricité : la somme des totaux dus égale les factures Sonelgaz. (b) Compte appels de fonds : charges décidées en AG (ascenseur, nettoyage, réparations, réserve de trésorerie) avec leur propre budget, leur propre règle de répartition par appel et leur propre historique. Un règlement est affecté à un compte précis à la saisie, jamais automatiquement à l'autre. Les reçus, relances et bilans montrent les deux soldes séparément. Chaque compte a son propre rapprochement (électricité contre factures Sonelgaz ; appels de fonds contre budget voté).
- **C13. Instantané \[VALIDÉ\].** À la validation du calcul, figer par appartement : statut, pourcentage, prix, index, poids, règle d'arrondi, référence de l'AG. Plus aucun recalcul ensuite.
- **C14. Estimation (dernier recours) \[VALIDÉ\].** Marquée « estimé » dans l'historique, régularisée au relevé suivant. Formule : moyenne des 4 derniers trimestres de l'appartement \[PROPOSÉ\].
- **C15. Imputation des paiements \[PROPOSÉ\].** Un paiement rembourse d'abord la dette la plus ancienne (nécessaire pour connaître l'ancienneté d'un impayé).

## 4. Rôles et droits (4 profils)

La vérification des droits se fait CÔTÉ SERVEUR dans chaque fonction sensible, jamais seulement en masquant des menus.

**super\_admin** (un seul, propriétaire du projet)

- Ne peut être ni supprimé, ni rétrogradé, ni désactivé, même par lui-même ou par requête directe. Seul un transfert explicite avec confirmation par mot de passe est possible (en plus, approbation du contrôleur \[PROPOSÉ\]).
- Crée, supprime, promeut et rétrograde les admins ; accorde ou retire des droits individuels ; réinitialise les mots de passe (avec obligation de changer le mot de passe à la prochaine connexion, et trace au journal) ; règle seul les seuils d'alerte et la durée de la fenêtre de relevé \[VALIDÉ\].
- Il a lui aussi un appartement. Ses opérations sur son propre appartement sont validées par le contrôleur ou par deux autres admins \[VALIDÉ\].
- Premier lancement : le premier compte créé ne doit PAS devenir super\_admin automatiquement. Exiger un code d'installation secret stocké dans les secrets \[PROPOSÉ, exigence de sécurité de l'audit\]. Après une restauration de base, personne d'autre ne doit pouvoir prendre ce rôle.

**admin** (plusieurs)

- Droits individuels accordés par le super\_admin. Catalogue exact des droits \[À TRANCHER\] ; socle commun : planifier, reporter et ouvrir manuellement la fenêtre de relevé. Droit « finances » : paiements, factures, appels de fonds \[À TRANCHER : le scinder en saisie des factures, encaissement et validation\].
- Un admin référent par bloc (A, B, C) relève les compteurs des absents avec photo \[VALIDÉ\].
- Un admin ne valide JAMAIS ses propres opérations (index, règlements, statut, pourcentage de son appartement) \[VALIDÉ\] : un autre admin valide.
- Seuls les admins saisissent les factures et index des 2 compteurs généraux.

**contrôleur** (nouveau, \[VALIDÉ\])

- Copropriétaire élu en AG, en lecture seule sur tout (journal, photos, calculs, paiements, rapprochements).
- Co-signe la validation du calcul de chaque trimestre : sans sa signature, les parts ne sont pas publiées.
- Co-valide les opérations de l'appartement du super\_admin ; participe au paiement à Sonelgaz (à deux) et à la décision de coupure ; peut signaler une anomalie ; ne modifie rien.
- &#91;À TRANCHER\] Nomination et révocation. Proposition : créé par le super\_admin sur décision d'AG inscrite, révocable seulement avec décision d'AG inscrite.

**occupant**

- Voit ses propres détails (solde, historique d'index et de charges, règlements) et change son mot de passe.
- Saisit son index avec photo pendant la fenêtre ; demande un changement de statut ; confirme son index et son solde de départ ; déclare un virement par relais (§7).
- Voit les scans des factures Sonelgaz et les photos des compteurs généraux \[VALIDÉ\].
- Transparence du calcul (total facture, kWh, prix, masse commune, somme des poids, détail de sa part) \[PROPOSÉ\].
- Droit « peut saisir son index » : par défaut pour tous ? \[À TRANCHER\].

**Création de compte**

- L'occupant fait une demande (identifiant, mot de passe, choix de l'appartement) ; le compte reste « en attente » ; un admin l'active après avoir rappelé le propriétaire. Un admin peut aussi créer un compte. Avant la connexion, la liste des appartements ne montre ni noms ni soldes. Protection anti-spam \[PROPOSÉ\].
- Un seul compte par appartement (contrainte UNIQUE). Plusieurs personnes par appartement \[À TRANCHER\].

## 5. Relevés, photos, fenêtre et alertes

**5.1 Fenêtre de relevé \[VALIDÉ\]**

- Planifiée par le super\_admin ou un admin (date et heure de début ; par défaut, la date du prochain relevé indiquée sur la facture Sonelgaz). Durée par défaut : 24 heures (au lieu de 3 h), modifiable par le super\_admin seul, valeur figée pour chaque fenêtre. Une seule fenêtre active à la fois.
- L'heure de référence est celle du serveur (base de données), jamais celle du téléphone. Streamlit gratuit n'a pas de tâche planifiée et s'endort : l'état ouvert ou fermé se calcule à chaque requête à partir des heures enregistrées, sans dépendre d'un processus actif.
- Ouverture manuelle anticipée par un admin (l'heure réelle devient le début). Report avant ouverture avec motif obligatoire et occupants prévenus. Prolongation : une seule fois, par le super\_admin seul, avec motif ; les relevés déjà envoyés restent valables. Relevés tardifs refusés. Tout est inscrit au journal.
- Rappels J-7, J-2 et le jour même, envoyés par un outil externe (l'application dort) \[À TRANCHER : WhatsApp ou e-mail\].

**5.2 Index saisi par l'occupant**

- Seulement fenêtre ouverte, pour son propre appartement, avec nouvel index ≥ ancien index (sauf compteur remplacé, voir C3).
- Photo OBLIGATOIRE : jpg ou png, 5 Mo maximum avant compression, redimensionnée à environ 1280 px (\~150 Ko), numéro du compteur lisible. L'heure du serveur est enregistrée ; la date de prise de vue est lue avant suppression des métadonnées EXIF, puis les EXIF sont supprimés. Aperçu avant envoi. Sans photo, l'envoi est impossible.
- Streamlit : utiliser st.camera\_input. La capture directe par file\_uploader n'existe pas ; tester la caméra arrière sur iPhone et Android et signaler les limites.
- Stockage privé dans Supabase Storage, affichage par URL signée à durée limitée. Protection contre le double envoi.

**5.3 Statuts et validation**

- Statuts : en\_attente, valide, refuse (avec motif ; l'occupant renvoie une photo), estime. Un admin valide en comparant la photo et le chiffre, jamais pour son propre appartement. Un index validé n'est plus modifiable par l'occupant ; une correction passe par un admin et est tracée.
- Le calcul n'utilise que les index validés ou estimés, et liste les appartements sans index avant de calculer. \[À TRANCHER\] : un index saisi par un admin est-il validé d'office, ou doit-il être validé par un autre admin ? (recommandé : validation par un autre admin pour les relevés de rattrapage.)

**5.4 Occupant absent \[VALIDÉ\]**

- L'admin référent du bloc relève lui-même le compteur avec photo sous 3 jours. En dernier recours : estimation (C14). Le voisin délégué est écarté.

**5.5 Démarrage \[VALIDÉ\]**

- Les index de départ et les soldes initiaux sont saisis manuellement par le super\_admin, sans photo. Ensuite : validation par un second admin ET confirmation par chaque occupant (bouton à sa première connexion ; une contestation bloque la saisie jusqu'à vérification). Les photos sont obligatoires dès les relevés suivants.
- &#91;À TRANCHER\] Dettes envers Sonelgaz héritées de l'ancienne gestion.

**5.6 Factures et compteurs généraux \[VALIDÉ\]**

- Scan ou photo de chaque facture Sonelgaz et photo des 2 compteurs généraux à chaque relevé : obligatoires, consultables par tous les occupants. Les dates de période des deux factures sont enregistrées. Seuls les admins saisissent les montants et index.

**5.7 Alertes \[VALIDÉ\]**

- Hausse à partir de 3 fois la moyenne de l'appartement ; baisse brutale sous 30 % de la moyenne ; appartement non occupé au-dessus d'un seuil par trimestre ; au 1er trimestre, comparaison avec la moyenne des autres appartements. Seuils réglables par le super\_admin seul. Les alertes vont aux admins et au contrôleur, elles informent seulement et ne changent jamais le calcul.
- Suivi du ratio compteurs généraux ÷ somme des sous-compteurs d'un trimestre à l'autre (les parties communes et les pertes sont normales) \[PROPOSÉ\].

**5.8 Changement de statut ou de pourcentage \[VALIDÉ\]**

- L'occupant fait la demande dans l'application ; un admin vérifie sur place ; un second admin ou le contrôleur valide ; pour un pourcentage inférieur à 100 %, la décision d'AG (date et numéro du procès-verbal) est inscrite ; effet au trimestre suivant. L'occupant ne peut jamais modifier ce statut lui-même.

**5.9 Conservation des photos**

- Ne pas implémenter la suppression automatique : 35 photos × 150 Ko × 4 trimestres ≈ 21 Mo par an, soit des décennies avec 1 Go. Durée de conservation à voter en AG (≥ 1 an proposé) \[À TRANCHER\].
